import SwiftUI

@Observable @MainActor
final class MobileState {
    private let files: MobilePreferences
    @ObservationIgnored let telemetry = MobileTelemetry.native()
    private(set) var settings = MobileSettings()
    private(set) var loaded = false
    private(set) var saving = false
    let history: SyncHistory
    private var settingsError: String?
    var error: String? { history.failed ? "mobile.sync.historyFailed" : settingsError }

    init(home: URL) {
        let storage = MobilePreferences(home: home)
        files = storage
        history = SyncHistory(files: storage)
    }

    var appearance: ColorScheme? {
        switch settings.theme {
        case .dark: .dark
        case .light: .light
        case .system: nil
        }
    }

    func restore() async {
        if !loaded {
            do {
                let persisted = try await files.readSettings()
                settings = telemetry.restore(persisted)
                loaded = true
            } catch {
                settingsError = "mobile.settings.loadFailed"
            }
        }
        await history.restore()
    }

    func retry() async {
        if history.failed {
            await history.restore()
        } else {
            settingsError = nil
            await restore()
        }
    }

    func binding<T>(_ key: WritableKeyPath<MobileSettings, T>) -> Binding<T> {
        Binding(get: { self.settings[keyPath: key] }, set: { value in
            var proposed = self.settings
            proposed[keyPath: key] = value
            self.update(proposed)
        })
    }

    func update(_ proposed: MobileSettings) {
        guard loaded, !saving else { return }
        saving = true
        telemetry.willSave(proposed)
        Task {
            defer { saving = false }
            do {
                try await files.writeSettings(proposed)
                settings = proposed
                telemetry.saved(proposed)
            } catch {
                settings = telemetry.effective(settings)
                telemetry.report(.persistence)
                settingsError = "mobile.settings.saveFailed"
            }
        }
    }

    func patch(_ vault: Vault, _ transform: (inout SyncRecord) -> Void) {
        history.patch(vault.id, transform)
    }

    func flush() async {
        await history.flush()
    }

    func persistHistory() async throws {
        try await history.persist()
    }
}

extension Workspace {
    var syncRecord: SyncRecord { state.history.records[active?.id ?? ""] ?? SyncRecord() }
    var gitVault: Bool { active?.repositoryURL != nil }
    var remoteVault: Bool { gitVault || linked }
    var manualGit: Bool { gitVault && !state.settings.autoGit }
    var lastSync: Date? { syncRecord.lastSuccess }
    var schedule: SyncSchedule { SyncSchedule(git: gitVault, linked: linked, autoGit: state.settings.autoGit) }

    func markChanged(_ paths: [String]) {
        feedback = nil
        guard remoteVault, let active else { return }
        uploadReview = nil
        gitReview = nil
        versions = []
        review = nil
        state.patch(active) { $0.mark(paths) }
        scheduleIdle()
    }

    func resetSchedule() {
        idle?.cancel()
        retries = 0
        guard remoteVault, schedule.poll != nil else { return }
        scheduleIdle(after: 1)
    }

    func scheduleIdle(after seconds: Int? = nil) {
        idle?.cancel()
        guard let interval = schedule.idle, foreground, let id = active?.id else { return }
        idle = Task { [weak self] in
            do { try await Task.sleep(for: .seconds(seconds ?? interval)) } catch { return }
            guard let self, active?.id == id else { return }
            self.automaticSync()
        }
    }

    func automaticSync() {
        guard foreground, schedule.poll != nil, review == nil, gitReview == nil,
              uploadReview == nil, syncRecord.allowsAutomaticSync else { return }
        guard !busy, presented == nil, linkedAsset == nil, saveAsset == nil, editor?.focused != true else {
            scheduleIdle()
            return
        }
        synchronize(automatic: true)
    }

    func completedSync(_ vault: Vault, revision: Int, excluding ignored: Set<String> = []) {
        retries = 0
        state.patch(vault) { $0.acknowledge(revision, at: Date(), excluding: ignored) }
        scheduleIdle(after: schedule.poll)
    }

    func failedSync(_ vault: Vault, kind: SyncRecord.Failure) {
        state.patch(vault) {
            $0.status = kind == .conflict ? .diverged : .failed
            $0.error = kind
            $0.phase = nil
            $0.lastFailureAt = Date().timeIntervalSince1970 * 1000
        }
        if kind == .retry {
            retries += 1
            scheduleIdle(after: schedule.retry(afterFailures: retries))
        }
    }
}
