import XCTest
@testable import TolariaCore

@MainActor
final class SyncSettingsTests: XCTestCase {
    func testBackgroundDrainWaitsUntilAutomaticSyncIsOff() async throws {
        let fixture = try VaultStorageFixture(self)
        let state = try await prepared(fixture)
        var off = state.settings
        off.autoGit = false
        state.update(off)
        XCTAssertFalse(state.gitModeReady)
        XCTAssertFalse(state.automaticGitEnabled)
        XCTAssertFalse(state.canStartBackgroundSync(linked: false))
        await state.flush()
        XCTAssertFalse(state.saving)
        XCTAssertFalse(state.settings.autoGit)
        let saved = try await MobilePreferences(home: fixture.home).readSettings()
        XCTAssertFalse(saved.autoGit)
    }

    func testFailedDisablePreventsAutomaticSyncAndCanBeRetried() async throws {
        let fixture = try VaultStorageFixture(self)
        let state = try await prepared(fixture)
        let path = "Documents/.tolaria-mobile-config/settings.json.pending"
        let obstruction = fixture.home.appending(path: path)
        try FileManager.default.createDirectory(at: obstruction, withIntermediateDirectories: false)
        var off = state.settings
        off.autoGit = false
        state.update(off)
        await state.flush()
        XCTAssertFalse(state.saving)
        let failure = try XCTUnwrap(state.automaticFailure)
        XCTAssertFalse(state.gitModeReady)
        XCTAssertFalse(state.automaticGitEnabled)
        XCTAssertFalse(state.canStartBackgroundSync(linked: false))
        try FileManager.default.removeItem(at: obstruction)
        var appearance = state.settings
        appearance.theme = .dark
        state.update(appearance)
        await state.flush()
        XCTAssertFalse(state.automaticGitEnabled)
        await state.retryAutomatic(failure)
        XCTAssertTrue(state.gitModeReady)
        XCTAssertEqual(state.settings.theme, .dark)
        XCTAssertNil(state.automaticFailure)
        XCTAssertFalse(state.settings.autoGit)
        XCTAssertNil(state.failure)
    }

    func testFailedAnalyticsChoiceCannotBeRetriedFromSync() async throws {
        let fixture = try VaultStorageFixture(self)
        let state = try await prepared(fixture)
        let path = "Documents/.tolaria-mobile-config/settings.json.pending"
        let obstruction = fixture.home.appending(path: path)
        try FileManager.default.createDirectory(at: obstruction, withIntermediateDirectories: false)
        var proposed = state.settings
        proposed.analytics = true
        state.update(proposed)
        await state.flush()
        XCTAssertNotNil(state.failure)
        XCTAssertNil(state.automaticFailure)
        XCTAssertFalse(state.canStartBackgroundSync(linked: false))
        XCTAssertTrue(state.canStartBackgroundSync(linked: true))
        XCTAssertFalse(state.settings.analytics)
    }

    func testFailedEnableKeepsManualGitAvailable() async throws {
        let fixture = try VaultStorageFixture(self)
        let state = try await prepared(fixture)
        var off = state.settings
        off.autoGit = false
        state.update(off)
        await state.flush()
        let path = "Documents/.tolaria-mobile-config/settings.json.pending"
        let obstruction = fixture.home.appending(path: path)
        try FileManager.default.createDirectory(at: obstruction, withIntermediateDirectories: false)
        var proposed = state.settings
        proposed.autoGit = true
        state.update(proposed)
        XCTAssertFalse(state.gitModeReady)
        await state.flush()
        XCTAssertTrue(state.gitModeReady)
        XCTAssertFalse(state.automaticGitEnabled)
        XCTAssertEqual(state.automaticFailure?.enabled, true)
    }

    private func prepared(_ fixture: VaultStorageFixture) async throws -> MobileState {
        var settings = MobileSettings()
        settings.autoGit = true
        try await MobilePreferences(home: fixture.home).writeSettings(settings)
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        addTeardownBlock { UserDefaults().removePersistentDomain(forName: suite) }
        let telemetry = MobileTelemetry(configuration: TelemetryConfiguration(), defaults: defaults, crash: nil)
        let state = MobileState(home: fixture.home, telemetry: telemetry)
        await state.restore()
        return state
    }
}
