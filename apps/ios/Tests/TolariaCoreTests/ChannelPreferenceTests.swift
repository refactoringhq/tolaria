import XCTest
@testable import TolariaCore

final class ChannelPreferenceTests: XCTestCase {
    let path = "Documents/.tolaria-mobile-config/settings.json"

    func testFreshAndLegacyClientsStartStableAndOptInPersistsOutsideTheVault() async throws {
        let fixture = try VaultStorageFixture(self)
        let settings = MobilePreferences(home: fixture.home)
        let fresh = try await settings.readSettings()
        XCTAssertEqual(fresh.updateChannel, .stable)
        try fixture.write(#"{"theme":"dark","autoGit":true}"#, to: path)
        let note = "Documents/Local Vaults/desk/Plan.md"
        let content = "# Plan\r\n\r\nUnpublished.\r\n"
        try fixture.write(content, to: note)
        var legacy = try await settings.readSettings()
        XCTAssertEqual(legacy.updateChannel, .stable)
        legacy.updateChannel = .alpha
        try await settings.writeSettings(legacy)
        let reopened = try await MobilePreferences(home: fixture.home).readSettings()
        XCTAssertEqual(reopened, legacy)
        XCTAssertEqual(try Data(contentsOf: fixture.home.appendingPathComponent(note)), Data(content.utf8))
    }

    func testFailedSaveDoesNotChangeTheChannelOnRelaunch() async throws {
        let fixture = try VaultStorageFixture(self)
        let original = #"{"updateChannel":"stable","theme":"light"}"#
        try fixture.write(original, to: path)
        let file = fixture.home.appendingPathComponent(path)
        let pending = file.appendingPathExtension("pending")
        try FileManager.default.createDirectory(at: pending, withIntermediateDirectories: false)
        let settings = MobilePreferences(home: fixture.home)
        var changed = try await settings.readSettings()
        changed.updateChannel = .alpha
        await expectVaultError { try await settings.writeSettings(changed) }
        XCTAssertEqual(try Data(contentsOf: file), Data(original.utf8))
        let newSession = try await MobilePreferences(home: fixture.home).readSettings()
        XCTAssertEqual(newSession.updateChannel, .stable)
        XCTAssertEqual(newSession.theme, .light)
    }

    func testInvalidChannelCannotEnableAlphaOrRewriteUnrecoverableSettings() async throws {
        let fixture = try VaultStorageFixture(self)
        let settings = MobilePreferences(home: fixture.home)
        let raw = #"{"updateChannel":"custom"}"#
        try fixture.write(raw, to: path)
        await expectVaultError { _ = try await settings.readSettings() }
        await expectVaultError { try await settings.writeSettings(MobileSettings()) }
        let bytes = try Data(contentsOf: fixture.home.appendingPathComponent(path))
        XCTAssertEqual(bytes, Data(raw.utf8))
    }
}
