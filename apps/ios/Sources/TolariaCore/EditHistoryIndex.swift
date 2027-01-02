import Foundation

/// Shared read-only access for local versions and the workspace timeline.
/// Creating a writable VaultOperationHistory here could replay a pending change.
struct EditHistoryIndex {
    let store: WorkspaceTextRecovery
    let directory: URL

    /// The lock covers just the small index and pending markers. A concurrent write invalidates the sample.
    func settledIndex() throws -> Data? {
        try workspaceMutationLock.withLock {
            try requireWorkspaceMutationRoot(store.root)
            let transfer = try workspaceFileURL(root: directory, path: "sync-draft.json")
            let markers = [store.journal, store.entryRecovery.journal, transfer]
            guard !markers.contains(where: { FileManager.default.fileExists(atPath: $0.path) }) else {
                throw WorkspaceFileError.externalChange
            }
            let index = try workspaceFileURL(root: directory, path: "history.json")
            guard FileManager.default.fileExists(atPath: index.path) else { return nil }
            // Alongside 100 undo records the index can retain thousands of local Trash identifiers.
            guard let data = try LocalVersionFile.read(index, limit: 2 * 1024 * 1024) else {
                throw CocoaError(.fileReadTooLarge)
            }
            return data
        }
    }
}
