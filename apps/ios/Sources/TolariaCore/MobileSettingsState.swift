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

    @discardableResult
    func update(_ proposed: MobileSettings) -> Task<Void, Never>? {
        guard loaded, !saving else { return nil }
        saving = true
        telemetry.willSave(proposed)
        return Task {
            defer { saving = false }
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
                failedChoice = proposed
                settings = telemetry.effective(settings)
                telemetry.report(.persistence)
                settingsError = .save(UUID())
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
