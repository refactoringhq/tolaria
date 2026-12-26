import SwiftUI

extension MobileState {
    convenience init(home: URL) {
        self.init(home: home, telemetry: .native())
    }

    var appearance: ColorScheme? {
        switch settings.theme {
        case .dark: .dark
        case .light: .light
        case .system: nil
        }
    }

    func binding<T>(_ key: WritableKeyPath<MobileSettings, T>) -> Binding<T> {
        Binding(get: { self.settings[keyPath: key] }, set: { value in
            var proposed = self.settings
            proposed[keyPath: key] = value
            self.update(proposed)
        })
    }
}

extension Workspace {
    var syncRecord: SyncRecord { state.history.records[active?.id ?? ""] ?? SyncRecord() }
    var gitVault: Bool { active?.repositoryURL != nil }
    var remoteVault: Bool { gitVault || linked }
    var manualGit: Bool { gitVault && !state.settings.autoGit }
    var lastSync: Date? { syncRecord.lastSuccess }
    var schedule: SyncSchedule { SyncSchedule(git: gitVault, linked: linked, autoGit: state.automaticGitEnabled) }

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
        conflicts.resolved(in: vault.id)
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
        if kind == .conflict && active?.id == vault.id {
            conflicts.received(in: vault.id, reviewing: presented == .sync)
        }
        if kind == .retry {
            retries += 1
            scheduleIdle(after: schedule.retry(afterFailures: retries))
        }
    }
}
