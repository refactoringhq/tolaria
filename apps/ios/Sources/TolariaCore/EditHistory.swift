import Foundation

struct EditHistory: Sendable {
    struct Target: Sendable {
        let vault: WorkspaceDirectoryIdentity
        // Purging one member of a bulk deletion revises its plan in place.
        let trashRevision: UUID?
        let record: UUID
        let redo: Bool
    }

    struct Entry: Identifiable, Sendable {
        let target: Target
        let summary: EditHistorySummary
        var id: UUID { target.record }
    }

    let undo: [Entry]
    let redo: [Entry]
}

extension VaultOperations {
    nonisolated func editHistory() async throws -> EditHistory {
        let index = try historyIndex()
        let root = try WorkspaceDirectoryIdentity(index.store.root)
        let initial = try index.settledIndex()
        let state = try EditHistoryIndex.state(initial)
        var budget = 8 * 1024 * 1024
        func rows(_ ids: [UUID], redo: Bool) throws -> [EditHistory.Entry] {
            try ids.reversed().map { id in
                try Task.checkCancellation()
                let target = EditHistory.Target(vault: root, trashRevision: state.trash?.revision,
                                                record: id, redo: redo)
                let summary = EditHistorySummary.read(id, in: index.directory, budget: &budget)
                return .init(target: target, summary: summary)
            }
        }
        let history = try EditHistory(undo: rows(state.undo, redo: false), redo: rows(state.redo, redo: true))
        try Task.checkCancellation()
        guard try index.settledIndex() == initial else { throw WorkspaceFileError.externalChange }
        try root.requireMatch(index.store.root)
        return history
    }

    /// The editor can finish saving while the sheet is closing. Hold the
    /// recursive writer lock from validating the visible row through replay.
    @discardableResult
    func applyHistory(_ target: EditHistory.Target) throws -> VaultChange {
        try workspaceMutationLock.withLock {
            let index = try historyIndex()
            try target.vault.requireMatch(index.store.root)
            let current = try EditHistoryIndex.state(index.settledIndex())
            guard current.trash?.revision == target.trashRevision,
                  (target.redo ? current.redo : current.undo).last == target.record else {
                throw WorkspaceFileError.externalChange
            }
            return target.redo ? try redo() : try undo()
        }
    }

    private nonisolated func historyIndex() throws -> EditHistoryIndex {
        try EditHistoryIndex(store: managedWorkspaceText(root.absoluteString, home: home),
                             directory: VaultOperationHistory.location(root: root, home: home))
    }
}

private extension EditHistoryIndex {
    static func state(_ data: Data?) throws -> VaultHistoryState {
        guard let data else { return VaultHistoryState() }
        let state = try VaultHistoryState.decode(data)
        guard state.pending == nil, state.draft == nil, state.purge == nil else {
            throw WorkspaceFileError.externalChange
        }
        return state
    }
}
