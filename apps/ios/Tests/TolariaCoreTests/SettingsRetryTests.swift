import XCTest
@testable import TolariaCore

@MainActor
final class SettingsRetryTests: XCTestCase {
    private let pending = "Documents/.tolaria-mobile-config/settings.json.pending"

    func testRetryRewritesFailedChannelChoiceAndSurvivesRelaunch() async throws {
        let fixture = try VaultStorageFixture(self)
        let state = try await prepared(fixture)
        var proposed = state.settings
        proposed.updateChannel = .alpha
        try await fail(proposed, state: state, in: fixture)
        XCTAssertEqual(state.settings.updateChannel, .stable)
        await state.retry(state.failure)
        XCTAssertNil(state.failure?.message)
        XCTAssertEqual(state.settings.updateChannel, .alpha)
        let restored = try await MobilePreferences(home: fixture.home).readSettings()
        XCTAssertEqual(restored.updateChannel, .alpha)
    }

    func testNewSuccessfulSaveSupersedesFailedOptInAndClearsError() async throws {
        let fixture = try VaultStorageFixture(self)
        let state = try await prepared(fixture)
        var proposed = state.settings
        proposed.analytics = true
        try await fail(proposed, state: state, in: fixture)
        XCTAssertFalse(state.settings.analytics)
        var newer = state.settings
        newer.theme = .dark
        state.update(newer)
        while state.saving { await Task.yield() }
        XCTAssertNil(state.failure?.message)
        await state.retry(state.failure)
        let restored = try await MobilePreferences(home: fixture.home).readSettings()
        XCTAssertEqual(restored, newer)
        XCTAssertFalse(restored.analytics)
    }

    func testRetryFailureKeepsTheChoiceAvailableForNextAttempt() async throws {
        let fixture = try VaultStorageFixture(self)
        let state = try await prepared(fixture)
        var proposed = state.settings
        proposed.theme = .dark
        try await fail(proposed, state: state, in: fixture)
        let folder = fixture.home.appending(path: pending)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
        await state.retry(state.failure)
        XCTAssertEqual(state.failure?.message, "mobile.settings.saveFailed")
        XCTAssertEqual(state.settings.theme, .system)
        try FileManager.default.removeItem(at: folder)
        await state.retry(state.failure)
        XCTAssertNil(state.failure?.message)
        XCTAssertEqual(state.settings.theme, .dark)
    }

    func testRetryForResolvedHistoryFailureCannotSaveAnAnalyticsChoice() async throws {
        let fixture = try VaultStorageFixture(self)
        let state = try await prepared(fixture)
        var proposed = state.settings
        proposed.analytics = true
        try await fail(proposed, state: state, in: fixture)
        let blocked = fixture.home.appending(path: "Documents/.tolaria-mobile-config/sync-history.json.pending")
        try FileManager.default.createDirectory(at: blocked, withIntermediateDirectories: false)
        state.history.patch("desk") { $0.mark(["Note.md"]) }
        await state.history.flush()
        XCTAssertEqual(state.failure?.message, "mobile.sync.historyFailed")
        let displayed = state.failure
        let delayed = { await state.retry(displayed) }
        try FileManager.default.removeItem(at: blocked)
        await state.history.restore()
        XCTAssertTrue(state.history.available)
        await delayed()
        XCTAssertEqual(state.failure?.message, "mobile.settings.saveFailed")
        XCTAssertFalse(state.settings.analytics)
        let persisted = try await MobilePreferences(home: fixture.home).readSettings()
        XCTAssertFalse(persisted.analytics)
    }

    func testOlderSaveButtonCannotSubmitAnotherFailedChoice() async throws {
        let fixture = try VaultStorageFixture(self)
        let state = try await prepared(fixture)
        var first = state.settings
        first.theme = .dark
        try await fail(first, state: state, in: fixture)
        let displayed = state.failure
        var newer = state.settings
        newer.analytics = true
        try await fail(newer, state: state, in: fixture)
        await state.retry(displayed)
        XCTAssertEqual(state.failure?.message, "mobile.settings.saveFailed")
        let persisted = try await MobilePreferences(home: fixture.home).readSettings()
        XCTAssertFalse(persisted.analytics)
    }

    private func prepared(_ fixture: VaultStorageFixture) async throws -> MobileState {
        try await MobilePreferences(home: fixture.home).writeSettings(MobileSettings())
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        addTeardownBlock { UserDefaults().removePersistentDomain(forName: suite) }
        let telemetry = MobileTelemetry(configuration: TelemetryConfiguration(), defaults: defaults, crash: nil)
        let state = MobileState(home: fixture.home, telemetry: telemetry)
        await state.restore()
        return state
    }

    private func fail(_ choice: MobileSettings, state: MobileState, in fixture: VaultStorageFixture) async throws {
        let folder = fixture.home.appending(path: pending)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
        state.update(choice)
        while state.saving { await Task.yield() }
        XCTAssertEqual(state.failure?.message, "mobile.settings.saveFailed")
        try FileManager.default.removeItem(at: folder)
    }
}
