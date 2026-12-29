import XCTest
@testable import TolariaCore

final class SyncHistoryTests: XCTestCase {
    private let file = "Documents/.tolaria-mobile-config/sync-history.json"

    @MainActor
    func testRemoveDownloadedCopyAlsoClearsItsPrivateSyncPaths() async throws {
        let fixture = try VaultStorageFixture(self)
        let files = MobilePreferences(home: fixture.home)
        let history = SyncHistory(files: files)
        await history.restore()
        history.patch("desk") { $0.mark(["Private.md"]) }
        history.patch("elsewhere") { $0.mark(["Other.md"]) }
        try await history.remove("desk")
        let updated = try await files.readHistory()
        XCTAssertNil(updated["desk"])
        XCTAssertTrue(updated["elsewhere"]?.pending("Other.md") == true)
        try await files.verifyHistory(updated)
    }

    @MainActor
    func testReadFailureRetainsEarlyEditsAndRebasesOntoTrustedRevisions() async throws {
        let fixture = try VaultStorageFixture(self)
        let files = MobilePreferences(home: fixture.home)
        let history = SyncHistory(files: files)
        try fixture.write("{invalid", to: file)
        await history.restore()
        XCTAssertTrue(history.failed)
        history.patch("desk") { $0.mark(["New.md", "Edited.md"]) }
        await history.flush()
        XCTAssertEqual(try String(contentsOf: fixture.home.appending(path: file), encoding: .utf8), "{invalid")
        var earlier = SyncRecord()
        earlier.mark(["Old.md", "Edited.md"])
        earlier.mark(["Other.md"])
        let baseline = ["desk": earlier, "shelf": SyncRecord()]
        try JSONEncoder().encode(baseline).write(to: fixture.home.appending(path: file))
        await history.restore()
        XCTAssertTrue(history.available)
        let persisted = try await files.readHistory()
        XCTAssertEqual(persisted["shelf"], baseline["shelf"])
        let current = try XCTUnwrap(persisted["desk"])
        XCTAssertTrue(current.pending("New.md"))
        XCTAssertTrue(current.pending("Old.md"))
        XCTAssertTrue(current.pending("Other.md"))
        XCTAssertEqual(current.pendingPaths.filter { $0.path == "Edited.md" }.map(\.revision), [3])
    }

    @MainActor
    func testWriteFailureRetriesLatestSnapshotWithoutRevertingToDisk() async throws {
        let fixture = try VaultStorageFixture(self)
        let files = MobilePreferences(home: fixture.home)
        let history = SyncHistory(files: files)
        await history.restore()
        let pending = fixture.home.appending(path: file + ".pending")
        try FileManager.default.createDirectory(at: pending, withIntermediateDirectories: true)
        history.patch("desk") { $0.mark(["First.md"]) }
        history.patch("desk") { $0.mark(["Second.md"]) }
        await history.flush()
        XCTAssertTrue(history.failed)
        XCTAssertFalse(history.available)
        try FileManager.default.removeItem(at: pending)
        await history.restore()
        XCTAssertTrue(history.available)
        let saved = try await files.readHistory()
        XCTAssertEqual(saved["desk"]?.pendingPaths.map(\.path), ["First.md", "Second.md"])
        XCTAssertEqual(saved, history.records)
    }

    @MainActor
    func testUploadBarrierFailsIfUnreadableOrUnwritableAndWaitsForPrivateMarkers() async throws {
        let fixture = try VaultStorageFixture(self)
        let files = MobilePreferences(home: fixture.home)
        let history = SyncHistory(files: files)
        try fixture.write("invalid", to: file)
        await history.restore()
        await expectVaultError { try await history.persist() }
        try fixture.write("{}", to: file)
        await history.restore()
        let pending = fixture.home.appending(path: file + ".pending")
        try FileManager.default.createDirectory(at: pending, withIntermediateDirectories: true)
        history.patch("desk") { $0.classifyLocalFiles(["Private.md"], through: 0) }
        await expectVaultError { try await history.persist() }
        try FileManager.default.removeItem(at: pending)
        await history.restore()
        history.patch("desk") { $0.classifyLocalFiles(["Private.md", "More.md"], through: 0) }
        try await history.persist()
        let saved = try await files.readHistory()
        XCTAssertEqual(saved["desk"]?.localOnlyPaths, ["Private.md", "More.md"])
    }

    @MainActor
    func testUploadBarrierRejectsLostExclusionsEvenWhenBackupIsReadable() async throws {
        let fixture = try VaultStorageFixture(self)
        let files = MobilePreferences(home: fixture.home)
        let history = SyncHistory(files: files)
        await history.restore()
        history.patch("desk") { $0.mark(["New.md"]) }
        history.patch("desk") { $0.classifyLocalFiles(["Private.md"], through: 1) }
        try await history.persist()
        // Simulate an older installation's stale backup alongside a damaged primary.
        try fixture.write("{}", to: file + ".backup")
        try fixture.write("invalid", to: file)
        await expectVaultError { try await history.persist() }
        XCTAssertFalse(history.available)
        await history.restore()
        try await history.persist()
        let saved = try await files.readHistory()
        XCTAssertEqual(saved["desk"]?.localOnlyPaths, ["Private.md"])
    }

    @MainActor
    func testRecoveredMoveMarksBothSidesAndDescendantsOnce() async throws {
        let fixture = try VaultStorageFixture(self)
        let files = MobilePreferences(home: fixture.home)
        let history = SyncHistory(files: files)
        await history.restore()
        let paths: Set<String> = ["Old", "New", "Old/Item.md", "New/Item.md", "References.md"]
        let change = VaultChange(moved: ["Old": "New"], deleted: [], changedPaths: paths,
                                 canUndo: true, canRedo: false)
        await history.recovered(change, in: "desk")
        let empty = VaultChange(moved: [:], deleted: [], changedPaths: [], canUndo: true, canRedo: false)
        await history.recovered(empty, in: "desk")
        let saved = try await files.readHistory()
        let current = try XCTUnwrap(saved["desk"])
        XCTAssertEqual(current.status, .pending)
        XCTAssertEqual(current.pendingRevision, 1)
        XCTAssertEqual(Set(current.pendingPaths.map(\.path)), paths)
        XCTAssertTrue(current.pending("New/Other.md"))
    }

    @MainActor
    func testIgnoredPathsWithBackslashDoNotPoisonSyncHistoryPersistence() async throws {
        let fixture = try VaultStorageFixture(self)
        let files = MobilePreferences(home: fixture.home)
        let history = SyncHistory(files: files)
        await history.restore()
        history.patch("desk") { $0.classifyLocalFiles(["Private.md", #"bad\name.md"#], through: 0) }
        try await history.persist()
        let saved = try await files.readHistory()
        XCTAssertEqual(saved["desk"]?.localOnlyPaths, ["Private.md"])
        XCTAssertFalse(history.failed)
    }
}
