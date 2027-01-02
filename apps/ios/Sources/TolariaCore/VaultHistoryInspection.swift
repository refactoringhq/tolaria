import Foundation

extension VaultOperationHistory {
    static func retireDraft(_ token: UUID, at directory: URL) throws {
        let file = try workspaceFileURL(root: directory, path: "history.json")
        var state = try VaultHistoryState.read(from: file)
        guard state.draft == token else { return }
        state.draft = nil
        try JSONEncoder().encode(state).write(to: file, options: .atomic)
        try? FileManager.default.removeItem(at: workspaceFileURL(root: directory, path: token.uuidString))
    }

    /// Removal must not implicitly replay a draft or an interrupted operation.
    static func requireSettled(at directory: URL) throws {
        let file = try workspaceFileURL(root: directory, path: "history.json")
        let current = try VaultHistoryState.read(from: file)
        guard current.pending == nil, current.draft == nil else { throw WorkspaceFileError.externalChange }
    }

    /// Only published, applied records are candidates. Never replay a pending change to inspect it.
    static func settledUndoIDs(in data: Data) throws -> [UUID] {
        let state = try VaultHistoryState.decode(data)
        guard state.pending == nil, state.draft == nil else { throw WorkspaceFileError.externalChange }
        return state.undo
    }

    /// Inspect a blocked editor save without running any history steps.
    static func stagedDraft(_ token: UUID, at directory: URL) throws -> VaultRevision {
        let file = try workspaceFileURL(root: directory, path: "history.json")
        let history = try VaultHistoryState.read(from: file)
        guard history.pending == nil, history.draft == token,
              !history.undo.contains(token), !history.redo.contains(token) else {
            throw WorkspaceFileError.externalChange
        }
        let planFile = try workspaceFileURL(root: directory, path: token.uuidString + "/plan.json")
        let plan = try JSONDecoder().decode(VaultOperationPlan.self, from: Data(contentsOf: planFile))
        guard plan.edits.count == 1, let edit = plan.edits.first, edit.path == edit.oldPath,
              plan.transfers.isEmpty, plan.preferences == nil, plan.propertyPath == nil,
              plan.moved.isEmpty, plan.deleted.isEmpty, plan.created.isEmpty, plan.localFlag == nil else {
            throw WorkspaceTextRecoveryError.invalidRecord
        }
        return edit
    }
}
