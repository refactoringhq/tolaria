import XCTest
@testable import TolariaCore

@MainActor
final class HistoryIntegrityTests: XCTestCase {
    private let file = "Documents/.tolaria-mobile-config/sync-history.json"

    func testOlderPrimaryCannotReplaceTheLatestBackupForTheSameNote() async throws {
        let fixture = try VaultStorageFixture(self)
        let history = SyncHistory(files: MobilePreferences(home: fixture.home))
        await history.restore()
        history.patch("desk") { $0.mark(["Draft.md"]) }
        try await history.persist()
        let primary = fixture.home.appending(path: file)
        let backup = fixture.home.appending(path: file + ".backup")
        let older = try Data(contentsOf: primary)
        history.patch("desk") { $0.mark(["Draft.md"]) }
        try await history.persist()
        let current = try Data(contentsOf: backup)
        try older.write(to: primary)
        await expectVaultError { try await history.persist() }
        XCTAssertFalse(history.available)
        XCTAssertEqual(try Data(contentsOf: backup), current)
        XCTAssertEqual(try Data(contentsOf: primary), older)
        await history.restore()
        try await history.persist()
        let cold = try await MobilePreferences(home: fixture.home).readHistory()
        XCTAssertEqual(cold["desk"]?.pendingPaths, [PendingPath(path: "Draft.md", revision: 2)])
        XCTAssertEqual(cold, history.records)
    }

    func testStaleFallbackDoesNotErasePendingNotesOnRetry() async throws {
        let fixture = try VaultStorageFixture(self)
        let history = SyncHistory(files: MobilePreferences(home: fixture.home))
        await history.restore()
        history.patch("desk") { $0.classifyLocalFiles(["Private.md"], through: 0) }
        try await history.persist()
        let backup = fixture.home.appending(path: file + ".backup")
        let older = try Data(contentsOf: backup)
        history.patch("desk") { $0.mark(["From.md", "To.md"]) }
        try await history.persist()
        try older.write(to: backup)
        try fixture.write("damaged", to: file)
        await expectVaultError { try await history.persist() }
        XCTAssertEqual(try Data(contentsOf: backup), older)
        XCTAssertFalse(history.available)
        await history.restore()
        try await history.persist()
        let cold = try await MobilePreferences(home: fixture.home).readHistory()
        XCTAssertEqual(cold["desk"]?.localOnlyPaths, ["Private.md"])
        XCTAssertEqual(cold["desk"]?.pendingPaths.map(\.path), ["From.md", "To.md"])
    }

    func testEqualRevisionCannotSubstitutePathsOrUnicodeSpellings() async throws {
        let fixture = try VaultStorageFixture(self)
        let files = MobilePreferences(home: fixture.home)
        let expected = ["desk": changed("Café.md")]
        for path in ["Other.md", "Cafe\u{301}.md"] {
            try await files.writeHistory(["desk": changed(path)])
            await expectVaultError { try await files.verifyHistory(expected) }
        }
        var approved = SyncRecord()
        approved.classifyLocalFiles(["Café.md"], through: 0)
        var substituted = SyncRecord()
        substituted.classifyLocalFiles(["Cafe\u{301}.md"], through: 0)
        try await files.writeHistory(["desk": substituted])
        await expectVaultError { try await files.verifyHistory(["desk": approved]) }
    }

    func testUnpublishedCommitAndRevisionWithoutPathsAreNotInterchangeable() async throws {
        let fixture = try VaultStorageFixture(self)
        let files = MobilePreferences(home: fixture.home)
        var record = changed(" New.md")
        XCTAssertTrue(record.pendingPaths.isEmpty)
        try await files.writeHistory(["desk": SyncRecord()])
        await expectVaultError { try await files.verifyHistory(["desk": record]) }
        try await files.writeHistory(["desk": record])
        record.recordCommit("abcdef12", through: record.pendingRevision)
        await expectVaultError { try await files.verifyHistory(["desk": record]) }
    }

    func testMatchingRecoveryCopyRepairsThePrimaryAndSurvivesItsOwnRemoval() async throws {
        for suffix in [".backup", ".pending"] {
            let fixture = try VaultStorageFixture(self)
            let saved = ["work": changed("Notes/Plan.md")]
            let bytes = try JSONEncoder().encode(saved)
            try fixture.write("damaged", to: file)
            try bytes.write(to: fixture.home.appending(path: file + suffix))
            let files = MobilePreferences(home: fixture.home)
            try await files.verifyHistory(saved)
            XCTAssertEqual(try Data(contentsOf: fixture.home.appending(path: file)), bytes)
            XCTAssertEqual(try Data(contentsOf: fixture.home.appending(path: file + ".backup")), bytes)
            for copy in Set([suffix, ".backup"]) {
                try FileManager.default.removeItem(at: fixture.home.appending(path: file + copy))
            }
            let cold = try await MobilePreferences(home: fixture.home).readHistory()
            XCTAssertEqual(cold, saved)
        }
    }

    func testRestoredPrimaryCannotBeOverwrittenDuringFallbackValidation() async throws {
        let fixture = try VaultStorageFixture(self)
        let config = VaultCatalogFile(home: fixture.home)
        let file = MobileConfigFile<[String: SyncRecord]>(config: config, name: "sync-history.json")
        let primary = try config.location("sync-history.json")
        let backup = try config.location("sync-history.json.backup")
        let original = ["desk": changed("Plan.md")]
        try file.write(original, backup: .current)
        let previous = try Data(contentsOf: backup)
        try Data("damaged".utf8).write(to: primary)
        let newer = try JSONEncoder().encode(["desk": changed("Another.md")])
        XCTAssertThrowsError(try file.verifyBackup { saved in
            XCTAssertEqual(saved, original)
            try newer.write(to: primary, options: .atomic)
        })
        XCTAssertEqual(try Data(contentsOf: primary), newer)
        XCTAssertEqual(try Data(contentsOf: backup), previous)
    }

    func testActivePhasesVerifyWithoutMutatingTheLiveOperation() async throws {
        let fixture = try VaultStorageFixture(self)
        let files = MobilePreferences(home: fixture.home)
        let history = SyncHistory(files: files)
        await history.restore()
        history.patch("desk") { record in
            record.recordCommit("12345678", through: 0)
            record.phase = .push
        }
        history.patch("other") { record in
            record.mark(["New.md"])
            record.phase = .fetch
        }
        history.patch("local") { record in
            record.status = .synced
            record.classifyLocalFiles(["Excluded.md"], through: 0)
        }
        try await history.persist()
        XCTAssertEqual(history.records["desk"]?.phase, .push)
        XCTAssertEqual(history.records["other"]?.phase, .fetch)
        let cold = try await MobilePreferences(home: fixture.home).readHistory()
        XCTAssertEqual(cold["desk"]?.status, .committed)
        XCTAssertNil(cold["desk"]?.phase)
        XCTAssertEqual(cold["other"]?.status, .pending)
        XCTAssertEqual(cold["local"]?.status, .local)
    }

    private func changed(_ path: String) -> SyncRecord {
        var record = SyncRecord()
        record.mark([path])
        return record
    }
}
