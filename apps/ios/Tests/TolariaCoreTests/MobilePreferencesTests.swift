import XCTest
@testable import TolariaCore

final class MobilePreferencesTests: XCTestCase {
    let path = "Documents/.tolaria-mobile-config/"

    func testInterruptedRollbackPreservesDisabledRenamingWithoutRestoringOldGrants() async throws {
        let fixture = try VaultStorageFixture(self)
        let previous = """
        {"theme":"dark","autoRename":false,"autoGit":true,
         "analytics":true,"crashReporting":true,"updateChannel":"alpha"}
        """
        try fixture.write(previous, to: path + "settings.json.backup")
        var expected = MobileSettings()
        expected.theme = .dark
        expected.autoRename = false
        let missing = try await MobilePreferences(home: fixture.home).readSettings()
        XCTAssertEqual(missing, expected)

        try fixture.write("{", to: path + "settings.json")
        let damaged = try await MobilePreferences(home: fixture.home).readSettings()
        XCTAssertEqual(damaged, expected)
        let backup = fixture.home.appending(path: path + "settings.json.backup")
        XCTAssertEqual(try Data(contentsOf: backup), Data(previous.utf8))
    }

    func testReactNativeSettingsAreReadAndRecoveredWithoutLosingChannel() async throws {
        let fixture = try VaultStorageFixture(self)
        let config = MobilePreferences(home: fixture.home)
        let initial = try await config.readSettings()
        XCTAssertFalse(initial.autoGit)
        XCTAssertFalse(initial.analytics)
        XCTAssertFalse(initial.crashReporting)
        let raw = #"{"autoGit":true,"theme":"dark","updateChannel":"alpha","uiScale":1.1}"#
        try fixture.write(raw, to: path + "settings.json")
        var saved = try await config.readSettings()
        XCTAssertTrue(saved.autoGit)
        XCTAssertEqual(saved.theme, .dark)
        XCTAssertEqual(saved.updateChannel, .alpha)
        saved.theme = .light
        try await config.writeSettings(saved)
        let roundTrip = try await config.readSettings()
        XCTAssertEqual(roundTrip, saved)
        try fixture.write(#"{"theme":"blue"}"#, to: path + "settings.json")
        let recovered = try await config.readSettings()
        XCTAssertEqual(recovered.theme, .dark)
        XCTAssertEqual(recovered.uiScale, 1.2)
    }

    func testInvalidFilesRemainUntouched() async throws {
        let fixture = try VaultStorageFixture(self)
        let config = MobilePreferences(home: fixture.home)
        try fixture.write(#"{"analytics":1}"#, to: path + "settings.json")
        await expectVaultError { _ = try await config.readSettings() }
        await expectVaultError { try await config.writeSettings(MobileSettings()) }
        let settings = fixture.home.appendingPathComponent(path + "settings.json")
        let source = try String(contentsOf: settings, encoding: .utf8)
        XCTAssertEqual(source, #"{"analytics":1}"#)
    }

    func testRestoringInterruptedSyncAndAcknowledgingOnlyTheCompletedRevision() async throws {
        let fixture = try VaultStorageFixture(self)
        let config = MobilePreferences(home: fixture.home)
        try fixture.write("""
        {"desk":{"status":"committed","lastSuccessAt":3000,"lastCommitId":"01234567","phase":"push","error":null}}
        """, to: path + "sync-history.json")
        var restored = try await config.readHistory()
        var record = try XCTUnwrap(restored["desk"])
        XCTAssertNil(record.phase)
        XCTAssertEqual(record.status, .pending)
        XCTAssertEqual(record.lastSuccess, Date(timeIntervalSince1970: 3))
        record.mark(["Before", "After", "Topic.md"])
        XCTAssertTrue(record.pending("After/Project/note.md"))
        XCTAssertFalse(record.pending("Afterthought/note.md"))
        let revision = record.pendingRevision
        record.mark(["Topic.md"])
        record.acknowledge(revision, at: Date(timeIntervalSince1970: 6))
        XCTAssertTrue(record.pending("Topic.md"))
        XCTAssertFalse(record.pending("After/Project/note.md"))
        XCTAssertEqual(record.status, .pending)
        restored["desk"] = record
        restored["other"] = SyncRecord()
        try await config.writeHistory(restored)
        let result = try await config.readHistory()
        XCTAssertEqual(result, restored)
        let data = try Data(contentsOf: fixture.home.appendingPathComponent(path + "sync-history.json"))
        let json = try JSONSerialization.jsonObject(with: data) as? [String: [String: Any]]
        XCTAssertTrue(json?["other"]?["lastCommitId"] is NSNull)
        XCTAssertEqual(json?["desk"]?["lastSuccessAt"] as? Double, 6000)
    }

    func testMalformedLedgerNeverBecomesSuccessfulSync() async throws {
        let fixture = try VaultStorageFixture(self)
        let config = MobilePreferences(home: fixture.home)
        try fixture.write("""
        {"desk":{"status":"synced","lastSuccessAt":null,"lastCommitId":null,"phase":null,"error":null,
        "pendingRevision":3,"pendingPaths":[{"path":"../outside","revision":4}]}}
        """, to: path + "sync-history.json")
        await expectVaultError { _ = try await config.readHistory() }
        await expectVaultError { try await config.writeHistory([:]) }
    }

    func testSyncScheduleDifferentiatesProviderAndRespectsManualGit() {
        let manual = SyncSchedule(git: true, linked: false, autoGit: false)
        XCTAssertNil(manual.idle)
        XCTAssertNil(manual.poll)
        let auto = SyncSchedule(git: true, linked: false, autoGit: true)
        XCTAssertEqual(auto.idle, 30)
        XCTAssertEqual(auto.poll, 120)
        XCTAssertEqual(auto.retry(afterFailures: 1), 30)
        XCTAssertEqual(auto.retry(afterFailures: 3), 120)
        XCTAssertEqual(auto.retry(afterFailures: 30), 300)
        let files = SyncSchedule(git: false, linked: true, autoGit: false)
        XCTAssertEqual(files.idle, 5)
        XCTAssertEqual(files.poll, 60)
    }
}
