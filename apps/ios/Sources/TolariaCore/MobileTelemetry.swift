import Foundation

enum TelemetryArea: String { case workspace, persistence, git }

@MainActor
protocol TelemetryCrashDriver: AnyObject {
    func start(dsn: String, metadata: [String: String]) throws
    func stop()
    func report(_ area: TelemetryArea)
}

/// All settings transitions and event admission are serialized with the app's settings store.
@MainActor
final class MobileTelemetry {
    private enum Key {
        static let analytics = "tolaria.telemetry.analytics.withdrawn"
        static let crashes = "tolaria.telemetry.crashes.withdrawn"
        static let purge = "tolaria.telemetry.crashes.pendingPurge"
    }

    private let configuration: TelemetryConfiguration
    private let defaults: UserDefaults
    private let crash: TelemetryCrashDriver?
    private let usage: UsageSession
    private var reporting = false
    private var previous: MobileSettings?

    init(configuration: TelemetryConfiguration, defaults: UserDefaults, crash: TelemetryCrashDriver?,
         connect: @escaping @MainActor () -> UsageConnection = { PostHogConnection() }) {
        self.configuration = configuration
        self.defaults = defaults
        self.crash = crash
        usage = UsageSession(configuration: configuration, connect: connect)
    }

    var usageAvailable: Bool { configuration.endpoint != nil }
    var crashesAvailable: Bool { crash != nil && configuration.dsn != nil }

    /// Keep a recovered crash untouched until preferences were read successfully.
    func restore(_ persisted: MobileSettings) -> MobileSettings {
        if let previous { return previous }
        let current = effective(persisted)
        previous = current
        usage.setEnabled(current.analytics)
        if current.crashReporting { startCrashes() } else { purgeCrashes() }
        return current
    }

    /// A failed or interrupted settings write must never reinstate withdrawn consent.
    func effective(_ persisted: MobileSettings) -> MobileSettings {
        var current = persisted
        if defaults.bool(forKey: Key.analytics) { current.analytics = false }
        if defaults.bool(forKey: Key.crashes) { current.crashReporting = false }
        return current
    }

    func willSave(_ next: MobileSettings) {
        guard var current = previous else { return }
        if current.analytics && !next.analytics {
            defaults.set(true, forKey: Key.analytics)
            usage.setEnabled(false)
            current.analytics = false
        }
        if current.crashReporting && !next.crashReporting {
            defaults.set(true, forKey: Key.crashes)
            purgeCrashes()
            current.crashReporting = false
        }
        previous = current
    }

    /// Invoke only after the settings store confirms persistence.
    func saved(_ next: MobileSettings) {
        guard let current = previous else { return }
        willSave(next)
        if next.analytics { defaults.removeObject(forKey: Key.analytics) }
        if next.crashReporting { defaults.removeObject(forKey: Key.crashes) }
        previous = next
        usage.setEnabled(next.analytics)
        if next.crashReporting { startCrashes() }
        if current.analytics {
            TelemetryEvent.changes(from: current, to: next).forEach(capture)
        }
    }

    func capture(_ event: TelemetryEvent) {
        usage.capture(event)
    }

    func report(_ area: TelemetryArea) {
        guard reporting else { return }
        crash?.report(area)
    }

    private func startCrashes() {
        guard !reporting, let crash, let dsn = configuration.dsn else { return }
        if defaults.bool(forKey: Key.purge) { purgeCrashes() }
        do {
            try crash.start(dsn: dsn, metadata: configuration.context)
            reporting = true
        } catch {
            purgeCrashes()
        }
    }

    private func purgeCrashes() {
        reporting = false
        defaults.set(true, forKey: Key.purge)
        guard let crash else { return }
        crash.stop()
        defaults.removeObject(forKey: Key.purge)
    }
}
