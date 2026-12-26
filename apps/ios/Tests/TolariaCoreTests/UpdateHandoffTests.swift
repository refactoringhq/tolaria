import XCTest
@testable import TolariaCore

@MainActor
final class UpdateHandoffTests: XCTestCase {
    private let config = "Documents/.tolaria-mobile-config/"
    private let request = UpdateHandoff(channel: .stable, vault: nil, editor: nil, visit: UUID())

    func testOpeningSeesTheLatestSettingsAndEditorRevisionsOnDisk() async throws {
        let fixture = try VaultStorageFixture(self)
        let state = try await prepared(fixture)
        var proposed = state.settings
        proposed.theme = .dark
        state.update(proposed)
        state.history.patch("desk") { $0.mark(["Draft.md"]) }
        state.history.patch("desk") { $0.mark(["Draft.md"]) }
        var deliveries = 0
        try await request.deliver(in: state) { self.request } open: {
            XCTAssertFalse(state.saving)
            let files = MobilePreferences(home: fixture.home)
            let preferences = try await files.readSettings()
            let history = try await files.readHistory()
            XCTAssertEqual(preferences, proposed)
            XCTAssertEqual(history["desk"]?.pendingPaths, [PendingPath(path: "Draft.md", revision: 2)])
            deliveries += 1
        }
        XCTAssertEqual(deliveries, 1)
    }

    func testFailedSettingsWriteKeepsTheOldChannelButStillBlocksOpening() async throws {
        let fixture = try VaultStorageFixture(self)
        let state = try await prepared(fixture)
        let path = fixture.home.appending(path: config + "settings.json.pending")
        try FileManager.default.createDirectory(at: path, withIntermediateDirectories: false)
        var proposed = state.settings
        proposed.updateChannel = .alpha
        state.update(proposed)
        await refuse(state)
        XCTAssertEqual(state.failure?.message, "mobile.settings.saveFailed")
        XCTAssertEqual(state.settings.updateChannel, .stable)
        try FileManager.default.removeItem(at: path)
        await state.retry(state.failure)
        XCTAssertEqual(state.settings.updateChannel, .alpha)
        await refuse(state)
    }

    func testOlderHistoryAfterSuccessfulAutosaveBlocksOpeningUntilRepaired() async throws {
        let fixture = try VaultStorageFixture(self)
        let state = try await prepared(fixture)
        state.history.patch("desk") { $0.mark(["Note.md"]) }
        await state.flush()
        try fixture.write("{}", to: config + "sync-history.json")
        XCTAssertNil(state.failure)
        await refuse(state)
        XCTAssertEqual(state.failure, .history)
        await state.retry(.history)
        var opened = false
        try await request.deliver(in: state) { self.request } open: { opened = true }
        XCTAssertTrue(opened)
    }

    func testAReplacedVaultOrEditorOrReopenedSettingsInvalidatesTheConfirmation() async throws {
        let fixture = try VaultStorageFixture(self)
        let state = try await prepared(fixture)
        let vault = Vault(id: "desk", label: "Desk", alias: nil, root: fixture.home, repositoryURL: nil)
        for changed in [
            UpdateHandoff(channel: .stable, vault: vault, editor: nil, visit: request.visit),
            UpdateHandoff(channel: .stable, vault: nil, editor: UUID(), visit: request.visit),
            UpdateHandoff(channel: .stable, vault: nil, editor: nil, visit: UUID())
        ] {
            await expectVaultError {
                try await request.deliver(in: state) { changed } open: { XCTFail("Stale confirmation") }
            }
        }
    }

    func testModalOpeningDuringVerificationPreventsDelivery() async throws {
        let fixture = try VaultStorageFixture(self)
        let state = try await prepared(fixture)
        var visible = true
        await expectVaultError {
            try await request.deliver(in: state) {
                defer { visible = false }
                return visible ? self.request : nil
            } open: { XCTFail("Settings no longer active") }
        }
        XCTAssertFalse(visible)
    }

    func testCancellationNeverOpensTheDestination() async throws {
        let fixture = try VaultStorageFixture(self)
        let state = try await prepared(fixture)
        let task = Task {
            try await request.deliver(in: state) { self.request } open: { XCTFail("Canceled") }
        }
        task.cancel()
        do {
            try await task.value
            XCTFail("Expected cancellation")
        } catch is CancellationError {
            XCTAssertNil(state.failure)
        }
    }

    func testFailedDestinationPropagatesWithoutChangingSettingsOrPendingWork() async throws {
        let fixture = try VaultStorageFixture(self)
        let state = try await prepared(fixture)
        state.history.patch("desk") { $0.mark(["Draft.md"]) }
        let pending = state.history.records
        do {
            try await request.deliver(in: state) { self.request } open: { throw URLError(.notConnectedToInternet) }
            XCTFail("Expected unavailable destination")
        } catch let error as URLError {
            XCTAssertEqual(error.code, .notConnectedToInternet)
        }
        XCTAssertEqual(state.history.records, pending)
        XCTAssertEqual(state.settings.updateChannel, .stable)
        XCTAssertNil(state.failure)
    }

    private func refuse(_ state: MobileState) async {
        await expectVaultError {
            try await request.deliver(in: state) { self.request } open: { XCTFail("Unsafe delivery") }
        }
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
}
