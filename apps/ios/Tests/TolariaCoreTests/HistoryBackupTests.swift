import XCTest
@testable import TolariaCore

final class HistoryBackupTests: XCTestCase {
    private let file = "Documents/.tolaria-mobile-config/sync-history.json"

    func testFirstExclusionsSurviveLossOfPrimaryOnColdLaunch() async throws {
        let fixture = try VaultStorageFixture(self)
        let files = MobilePreferences(home: fixture.home)
        let current = ["desk": protecting(["Private.png"]), "other": protecting(["Other.txt"])]
        try await files.writeHistory(current)
        try FileManager.default.removeItem(at: fixture.home.appending(path: file))
        let cold = try await MobilePreferences(home: fixture.home).readHistory()
        XCTAssertEqual(cold, current)
    }

    func testNewAndReleasedExclusionsBothReplaceTheReplica() async throws {
        let fixture = try VaultStorageFixture(self)
        let files = MobilePreferences(home: fixture.home)
        let older = ["desk": protecting(["Old.png"])]
        let current = ["desk": protecting(["Private.png", "Second.png"])]
        try await files.writeHistory(older)
        try await files.writeHistory(current)
        try fixture.write("damaged", to: file)
        let cold = try await MobilePreferences(home: fixture.home).readHistory()
        XCTAssertEqual(cold, current)
        let released = ["desk": protecting([])]
        try await files.writeHistory(released)
        try fixture.write("damaged", to: file)
        let later = try await MobilePreferences(home: fixture.home).readHistory()
        XCTAssertEqual(later, released)
    }

    @MainActor
    func testLegacyPrimaryRepairsStaleBackupBeforeUpload() async throws {
        let fixture = try VaultStorageFixture(self)
        let current = ["desk": protecting(["Private.txt"])]
        try fixture.write("{}", to: file + ".backup")
        try fixture.write("{}", to: file)
        try JSONEncoder().encode(current).write(to: fixture.home.appending(path: file))
        let history = SyncHistory(files: MobilePreferences(home: fixture.home))
        await history.restore()
        try await history.persist()
        try fixture.write("invalid", to: file)
        let cold = try await MobilePreferences(home: fixture.home).readHistory()
        XCTAssertEqual(cold, current)
    }

    @MainActor
    func testUnwritableReplicaRefusesUploadUntilRecovered() async throws {
        let fixture = try VaultStorageFixture(self)
        let files = MobilePreferences(home: fixture.home)
        try fixture.write("{}", to: file)
        let backup = fixture.home.appending(path: file + ".backup")
        try FileManager.default.createDirectory(at: backup, withIntermediateDirectories: true)
        let history = SyncHistory(files: files)
        await history.restore()
        await expectVaultError { try await history.persist() }
        XCTAssertFalse(history.available)
        try FileManager.default.removeItem(at: backup)
        await history.restore()
        try await history.persist()
        XCTAssertTrue(history.available)
    }

    func testSettingsStillRecoverPreviousSafePreferences() async throws {
        let fixture = try VaultStorageFixture(self)
        let files = MobilePreferences(home: fixture.home)
        var settings = MobileSettings()
        settings.theme = .dark
        try await files.writeSettings(settings)
        settings.theme = .light
        try await files.writeSettings(settings)
        try fixture.write("bad", to: "Documents/.tolaria-mobile-config/settings.json")
        let cold = try await MobilePreferences(home: fixture.home).readSettings()
        XCTAssertEqual(cold.theme, .dark)
    }

    private func protecting(_ paths: Set<String>) -> SyncRecord {
        var record = SyncRecord()
        record.classifyLocalFiles(paths, through: 0)
        return record
    }
}
