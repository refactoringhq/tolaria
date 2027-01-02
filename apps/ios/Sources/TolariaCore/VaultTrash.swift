import Foundation

extension VaultOperations {
    /// Opening a preview never runs recovery, marks a document as opened or changes the history.
    func trashItems() throws -> [TrashItem] {
        try inspectTrash { try $0.items() }
    }

    func trashNote(_ item: TrashItem) throws -> Note {
        try inspectTrash { try $0.note(item) }
    }

    func trashDestination(_ item: TrashItem) throws -> TrashDestination {
        try inspectTrash {
            try $0.verify(item)
            return try TrashDestination(item, root: $0.root)
        }
    }

    @discardableResult
    func restoreTrash(_ item: TrashItem, to path: String) throws -> VaultChange {
        try coordinate { try $0.restoreTrash(item, to: path) }
    }

    @discardableResult
    func purgeTrash(_ item: TrashItem) throws -> VaultChange {
        try coordinate { try $0.purgeTrash(item) }
    }

    private func inspectTrash<Value>(_ action: (TrashArchive) throws -> Value) throws -> Value {
        try Task.checkCancellation()
        let folder = try VaultOperationHistory.location(root: root, home: home)
        let store = try managedWorkspaceText(root.absoluteString, home: home)
        let file = try workspaceFileURL(root: folder, path: "history.json")
        let initial = try trashSnapshot(file, store: store)
        let archive = TrashArchive(root: store.root, directory: folder, index: initial.trash ?? TrashIndex())
        let value = try action(archive)
        try Task.checkCancellation()
        let final = try trashSnapshot(file, store: store)
        guard final.trash == initial.trash, final.vault == initial.vault else {
            throw WorkspaceFileError.externalChange
        }
        return value
    }

    private func trashSnapshot(
        _ file: URL, store: WorkspaceTextRecovery
    ) throws -> (trash: TrashIndex?, vault: WorkspaceDirectoryIdentity) {
        try workspaceMutationLock.withLock {
            try requireWorkspaceMutationRoot(store.root)
            let current = try VaultHistoryState.read(from: file)
            guard current.pending == nil, current.draft == nil, current.purge == nil else {
                throw WorkspaceFileError.externalChange
            }
            return (current.trash, try WorkspaceDirectoryIdentity(store.root))
        }
    }
}
