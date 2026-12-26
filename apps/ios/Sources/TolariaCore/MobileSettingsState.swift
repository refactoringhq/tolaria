import Foundation
import Observation

@Observable @MainActor
final class MobileState {
    private let files: MobilePreferences
    @ObservationIgnored let telemetry: MobileTelemetry
    private(set) var settings = MobileSettings()
    private(set) var loaded = false
    private(set) var saving = false
    let history: SyncHistory
    @ObservationIgnored private var failedChoice: MobileSettings?
    @ObservationIgnored private var settingsTask: Task<Void, Never>?
    private(set) var changingAutomaticGit = false
    private(set) var automaticFailure: AutomaticChoice?

    struct AutomaticChoice: Equatable {
        let id = UUID()
        let enabled: Bool
    }

    var gitModeReady: Bool {
        loaded && !changingAutomaticGit && automaticFailure?.enabled != false
    }

    var automaticGitEnabled: Bool { gitModeReady && settings.autoGit }

    func canStartBackgroundSync(linked: Bool) -> Bool {
        guard !Task.isCancelled, history.available else { return false }
        return linked || (gitModeReady && !saving && failure == nil)
    }

    enum Failure: Equatable {
        case history
        case load
        case save(UUID)

        var message: String {
            switch self {
            case .history: "mobile.sync.historyFailed"
            case .load: "mobile.settings.loadFailed"
            case .save: "mobile.settings.saveFailed"
            }
        }
    }

    private var settingsError: Failure?
    var failure: Failure? { history.failed ? .history : settingsError }

    #if DEBUG
    private var interruptRead = ProcessInfo.processInfo.environment["TOLARIA_FAIL_FIRST_SETTINGS_READ"] == "1"
    private var interruptSave = ProcessInfo.processInfo.environment["TOLARIA_FAIL_FIRST_SETTINGS_WRITE"] == "1"
    #endif

    init(home: URL, telemetry: MobileTelemetry) {
        self.telemetry = telemetry
        let storage = MobilePreferences(home: home)
        files = storage
        history = SyncHistory(files: storage)
    }

    func restore() async {
        if !loaded {
            do {
                #if DEBUG
                if interruptRead {
                    interruptRead = false
                    throw CocoaError(.fileReadCorruptFile)
                }
                #endif
                let persisted = try await files.readSettings()
                settings = telemetry.restore(persisted)
                loaded = true
                settingsError = nil
            } catch {
                settingsError = .load
            }
        }
        await history.restore()
    }

    func retry(_ displayed: Failure?) async {
        guard let displayed, displayed == failure, !saving else { return }
        switch displayed {
        case .history: await history.restore()
        case .load:
            settingsError = nil
            await restore()
        case .save:
            if let failedChoice { await update(failedChoice)?.value }
        }
    }

    /// A retry from the cloud panel changes only the Git preference.
    func retryAutomatic(_ choice: AutomaticChoice) async {
        guard choice == automaticFailure, !saving else { return }
        var latest = settings
        latest.autoGit = choice.enabled
        await update(latest)?.value
    }

    @discardableResult
    func update(_ proposed: MobileSettings) -> Task<Void, Never>? {
        guard loaded, !saving else { return nil }
        saving = true
        changingAutomaticGit = settings.autoGit != proposed.autoGit
        if changingAutomaticGit { automaticFailure = nil }
        telemetry.willSave(proposed)
        let task = Task {
            defer {
                saving = false
                changingAutomaticGit = false
                settingsTask = nil
            }
            do {
                #if DEBUG
                if interruptSave {
                    interruptSave = false
                    throw CocoaError(.fileWriteOutOfSpace)
                }
                #endif
                try await files.writeSettings(proposed)
                failedChoice = nil
                settingsError = nil
                settings = proposed
                telemetry.saved(proposed)
            } catch {
                if changingAutomaticGit { automaticFailure = AutomaticChoice(enabled: proposed.autoGit) }
                failedChoice = proposed
                settings = telemetry.effective(settings)
                if proposed.updateChannel != settings.updateChannel {
                    telemetry.capture(.update(proposed.updateChannel, outcome: .failed))
                }
                telemetry.report(.persistence)
                settingsError = .save(UUID())
            }
        }
        settingsTask = task
        return task
    }

    func patch(_ vault: Vault, _ transform: (inout SyncRecord) -> Void) {
        history.patch(vault.id, transform)
    }

    func flush() async {
        repeat {
            while let settingsTask { await settingsTask.value }
            await history.flush()
        } while settingsTask != nil
    }

    func persistHistory() async throws {
        try await history.persist()
    }
}
