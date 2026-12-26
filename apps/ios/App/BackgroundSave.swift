import UIKit

@MainActor
final class BackgroundSave {
    private let lease = WorkspaceBackgroundLease { token in
        UIApplication.shared.endBackgroundTask(UIBackgroundTaskIdentifier(rawValue: token))
    }
    private var current: UUID?
    private var activity: Task<Void, Never>?
    private var captured: Task<Void, Never>?

    func begin(in workspace: Workspace) {
        guard current == nil else { joinSave(in: workspace); return }
        let id = UUID()
        current = id
        captured = workspace.operation
        let available = lease.begin(id.uuidString, request: { expiry in
            let token = UIApplication.shared.beginBackgroundTask(withName: "Save vault") { expiry() }
            return token == .invalid ? nil : token.rawValue
        }, expired: { [weak self] in self?.expire(id) })
        guard current == id else { return }
        activity = Task {
            defer { finish(id) }
            do {
                guard workspace.editor?.finishComposition() != false else { throw WorkspaceFileError.externalChange }
                try await workspace.editor?.flush()
                await workspace.state.flush()
                try Task.checkCancellation()
                if available { await continueWork(workspace) }
            } catch is CancellationError {
                return
            } catch {
                workspace.failed = "mobile.vaults.saveFailed"
            }
            await workspace.state.flush()
        }
    }

    private func joinSave(in workspace: Workspace) {
        if workspace.saveAsset != nil { captured = captured ?? workspace.operation }
    }

    private func continueWork(_ workspace: Workspace) async {
        if captured == nil, workspace.state.canStartBackgroundSync(linked: workspace.linked),
           !workspace.foreground, workspace.saveAsset == nil,
           workspace.schedule.shouldContinue(workspace.syncRecord), workspace.uploadReview == nil {
            workspace.synchronize(automatic: true)
            captured = workspace.operation
        }
        let active = captured
        await active?.value
        if workspace.saveAsset != nil { await workspace.operation?.value }
    }

    private func expire(_ id: UUID) {
        guard current == id else { return }
        activity?.cancel()
        captured?.cancel()
        finish(id)
    }

    private func finish(_ id: UUID) {
        guard current == id else { return }
        lease.end(id.uuidString)
        captured = nil
        activity = nil
        current = nil
    }
}
