import XCTest
@testable import TolariaCore

final class TelemetryConsentTests: XCTestCase {
    @MainActor
    func testOffWhileLoadingAndNoCrossConsentOnRestore() async throws {
        let fixture = try Chart()
        let service = fixture.make()
        var settings = MobileSettings()
        settings.analytics = true
        service.capture(.noteCreated)
        service.report(.git)
        service.saved(settings)
        service.willSave(settings)
        XCTAssertTrue(fixture.history.isEmpty)
        XCTAssertTrue(fixture.requests.isEmpty)
        XCTAssertEqual(fixture.connections, 0)
        XCTAssertEqual(service.restore(settings), settings)
        service.capture(.noteCreated)
        service.report(.workspace)
        XCTAssertEqual(fixture.requests.count, 1)
        XCTAssertEqual(fixture.history, ["stop"])
        XCTAssertTrue(fixture.crashContext.isEmpty)
    }

    @MainActor
    func testOptInOnlyAfterSuccessfulSaveAndImmediateIndependentRevocation() async throws {
        let fixture = try Chart()
        let service = fixture.make()
        var settings = service.restore(MobileSettings())
        settings.crashReporting = true
        service.willSave(settings)
        service.report(.workspace)
        XCTAssertEqual(fixture.history, ["stop"])
        service.saved(settings)
        service.report(.persistence)
        service.capture(.noteCreated)
        XCTAssertEqual(fixture.history, ["stop", "start", "persistence"])
        XCTAssertEqual(fixture.crashContext["device_family"], "phone")
        XCTAssertTrue(fixture.requests.isEmpty)
        settings.analytics = true
        service.willSave(settings)
        service.capture(.noteCreated)
        XCTAssertTrue(fixture.requests.isEmpty)
        service.saved(settings)
        service.capture(.noteCreated)
        settings.crashReporting = false
        service.willSave(settings)
        service.report(.workspace)
        service.capture(.noteDeleted)
        XCTAssertEqual(fixture.requests.count, 2)
        XCTAssertEqual(fixture.history, ["stop", "start", "persistence", "stop"])
    }

    @MainActor
    func testPressureDropsEventsOldCompletionsCannotFreeNewSlotsAndRegrantRotatesIdentity() async throws {
        let fixture = try Chart()
        let service = fixture.make()
        var settings = MobileSettings()
        settings.analytics = true
        _ = service.restore(settings)
        for _ in 0..<20 { service.capture(.searchUsed) }
        XCTAssertEqual(fixture.requests.count, 8)
        XCTAssertEqual(try fixture.identity(0), try fixture.identity(7))
        fixture.pending[0]()
        service.capture(.searchUsed)
        XCTAssertEqual(fixture.requests.count, 9)
        settings.analytics = false
        service.willSave(settings)
        service.capture(.searchUsed)
        XCTAssertEqual(fixture.cancellations, 1)
        XCTAssertEqual(fixture.requests.count, 9)
        service.saved(settings)
        settings.analytics = true
        service.willSave(settings)
        service.saved(settings)
        for _ in 0..<8 { service.capture(.searchUsed) }
        fixture.pending[1]()
        service.capture(.searchUsed)
        XCTAssertEqual(fixture.requests.count, 17)
        XCTAssertNotEqual(try fixture.identity(0), try fixture.identity(9))
        XCTAssertEqual(fixture.connections, 2)
    }

    @MainActor
    func testFailedOptOutWriteRemainsRevokedAfterRelaunchUntilExplicitRegrant() async throws {
        let fixture = try Chart()
        var settings = MobileSettings()
        settings.analytics = true
        settings.crashReporting = true
        let first = fixture.make()
        _ = first.restore(settings)
        first.willSave(MobileSettings())
        let second = fixture.make()
        XCTAssertEqual(second.restore(settings), MobileSettings())
        second.capture(.searchUsed)
        second.report(.git)
        XCTAssertEqual(fixture.history, ["start", "stop", "stop"])
        XCTAssertTrue(fixture.requests.isEmpty)
        second.willSave(settings)
        second.saved(settings)
        second.capture(.searchUsed)
        XCTAssertEqual(fixture.requests.count, 1)
        XCTAssertEqual(fixture.history.last, "start")
    }

    @MainActor
    func testChannelReportsOnlyConfirmedChangesWithContinuousConsent() async throws {
        let chart = try Chart()
        let service = chart.make()
        var choice = service.restore(MobileSettings())
        choice.updateChannel = .alpha
        service.saved(choice)
        choice.analytics = true
        choice.updateChannel = .stable
        service.saved(choice)
        XCTAssertTrue(chart.requests.isEmpty)
        choice.updateChannel = .alpha
        service.willSave(choice)
        XCTAssertTrue(chart.requests.isEmpty)
        service.saved(choice)
        service.saved(choice)
        choice.analytics = false
        choice.updateChannel = .stable
        service.willSave(choice)
        service.saved(choice)
        XCTAssertEqual(chart.requests.count, 1)
        try chart.checkChannel(0, expected: "alpha", outcome: "unavailable")
    }

    @MainActor
    func testChannelWriteFailureAndRetryHaveDistinctOutcomes() async throws {
        let chart = try Chart()
        let fixture = try VaultStorageFixture(self)
        var settings = MobileSettings()
        settings.analytics = true
        settings.updateChannel = .alpha
        try await MobilePreferences(home: fixture.home).writeSettings(settings)
        let state = MobileState(home: fixture.home, telemetry: chart.make())
        await state.restore()
        XCTAssertTrue(chart.requests.isEmpty)
        settings.updateChannel = .stable
        let pending = fixture.home.appending(path: "Documents/.tolaria-mobile-config/settings.json.pending")
        try FileManager.default.createDirectory(at: pending, withIntermediateDirectories: false)
        await state.update(settings)?.value
        XCTAssertEqual(state.settings.updateChannel, .alpha)
        XCTAssertEqual(chart.requests.count, 1)
        try FileManager.default.removeItem(at: pending)
        await state.retry(state.failure)
        XCTAssertEqual(state.settings.updateChannel, .stable)
        XCTAssertEqual(chart.requests.count, 2)
        try chart.checkChannel(0, expected: "stable", outcome: "failed")
        try chart.checkChannel(1, expected: "stable", outcome: "unavailable")
    }

    @MainActor
    func testFailedChannelSaveWithConsentWithdrawnIsSilent() async throws {
        let chart = try Chart()
        let fixture = try VaultStorageFixture(self)
        var settings = MobileSettings()
        settings.analytics = true
        try await MobilePreferences(home: fixture.home).writeSettings(settings)
        let state = MobileState(home: fixture.home, telemetry: chart.make())
        await state.restore()
        settings.updateChannel = .alpha
        settings.analytics = false
        let pending = fixture.home.appending(path: "Documents/.tolaria-mobile-config/settings.json.pending")
        try FileManager.default.createDirectory(at: pending, withIntermediateDirectories: false)
        await state.update(settings)?.value
        XCTAssertNotNil(state.failure)
        XCTAssertFalse(state.settings.analytics)
        XCTAssertTrue(chart.requests.isEmpty)
    }

    @MainActor
    func testMissingConfigurationAndFailedCrashStartupStaySilent() async throws {
        let fixture = try Chart()
        var settings = MobileSettings()
        settings.analytics = true
        settings.crashReporting = true
        let unconfigured = fixture.make(configured: false)
        _ = unconfigured.restore(settings)
        unconfigured.capture(.noteCreated)
        unconfigured.report(.git)
        XCTAssertTrue(fixture.history.isEmpty)
        XCTAssertEqual(fixture.connections, 0)
        fixture.failStartup = true
        let configured = fixture.make()
        _ = configured.restore(settings)
        configured.report(.git)
        configured.capture(.noteCreated)
        XCTAssertEqual(fixture.history, ["start", "stop"])
        XCTAssertEqual(fixture.requests.count, 1)
    }

    @MainActor
    func testOptOutInAnSDKFreeBuildPurgesOldGenerationBeforeFutureStart() async throws {
        let fixture = try Chart()
        let local = fixture.make(vendor: false)
        var settings = local.restore(MobileSettings())
        settings.crashReporting = true
        local.willSave(settings)
        local.saved(settings)
        let updated = fixture.make()
        _ = updated.restore(settings)
        XCTAssertEqual(fixture.history, ["stop", "start"])
    }
}

@MainActor
private final class Chart: UsageConnection, TelemetryCrashDriver {
    var history = [String]()
    var requests = [URLRequest]()
    var pending = [@MainActor @Sendable () -> Void]()
    var connections = 0
    var cancellations = 0
    var failStartup = false
    var crashContext = [String: String]()
    private let suite = UUID().uuidString
    private let defaults: UserDefaults

    init() throws {
        defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
    }

    deinit {
        defaults.removePersistentDomain(forName: suite)
    }

    func make(configured: Bool = true, vendor: Bool = true) -> MobileTelemetry {
        let settings = TelemetryConfiguration(
            host: "https://usage.invalid", key: "phc_example", dsn: "https://public@crash.invalid/42",
            build: TelemetryBuild(family: .phone)
        )
        return MobileTelemetry(configuration: configured ? settings : TelemetryConfiguration(),
                               defaults: defaults, crash: vendor ? self : nil) { [self] in
            connections += 1
            return self
        }
    }

    func checkChannel(_ index: Int, expected: String, outcome: String) throws {
        let request = try XCTUnwrap(requests.dropFirst(index).first)
        let data = try XCTUnwrap(request.httpBody)
        let event = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        XCTAssertEqual(event["event"] as? String, "mobile_update_channel_selected")
        let properties = try XCTUnwrap(event["properties"] as? [String: Any])
        XCTAssertEqual(properties["channel"] as? String, expected)
        XCTAssertEqual(properties["outcome"] as? String, outcome)
        let system = Set(TelemetryBuild(family: .phone).tags.keys).union(["$geoip_disable", "$process_person_profile"])
        XCTAssertEqual(Set(properties.keys).subtracting(system), ["channel", "outcome"])
    }

    func identity(_ index: Int) throws -> String {
        let data = try XCTUnwrap(requests[index].httpBody)
        let object = try JSONSerialization.jsonObject(with: data)
        let body = try XCTUnwrap(object as? [String: Any])
        return try XCTUnwrap(body["distinct_id"] as? String)
    }

    func send(_ request: URLRequest, completion: @escaping @MainActor @Sendable () -> Void) {
        requests.append(request)
        pending.append(completion)
    }

    func cancel() { cancellations += 1 }

    func start(dsn: String, metadata: [String: String]) throws {
        XCTAssertEqual(dsn, "https://public@crash.invalid/42")
        history.append("start")
        crashContext = metadata
        if failStartup { throw CocoaError(.fileWriteUnknown) }
    }

    func stop() { history.append("stop") }
    func report(_ area: TelemetryArea) { history.append(area.rawValue) }
}
