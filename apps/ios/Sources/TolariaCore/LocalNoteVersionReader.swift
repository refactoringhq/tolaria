import Foundation

extension VaultOperations {
    /// Read saved versions without occupying the vault writer during file coordination or plan decoding.
    nonisolated func localVersions(for note: Note) async throws -> LocalNoteHistory {
        try Task.checkCancellation()
        guard note.source.utf8.count <= 1024 * 1024 else { return LocalNoteHistory(versions: [], partial: true) }
        let store = try managedWorkspaceText(root.absoluteString, home: home)
        let directory = try VaultOperationHistory.location(root: root, home: home)
        let reader = LocalNoteVersionReader(store: store, directory: directory, path: note.path,
                                            source: Data(note.source.utf8))
        do {
            return try reader.versions()
        } catch CocoaError.fileReadTooLarge {
            return LocalNoteHistory(versions: [], partial: true)
        }
    }
}

private struct LocalNoteVersionReader {
    let store: WorkspaceTextRecovery
    let directory: URL
    let path: String
    let source: Data

    func versions() throws -> LocalNoteHistory {
        let initial = try settledIndex()
        let ids = try initial.map { try VaultOperationHistory.settledUndoIDs(in: $0) } ?? []
        guard let identity = try currentNote() else { return LocalNoteHistory(versions: [], partial: true) }
        guard !ids.isEmpty else { return LocalNoteHistory(versions: [], partial: false) }
        let chain = LocalVersionChain(path: path, source: source, identity: identity)
        let result = try chain.previous(in: directory, undo: ids)
        try Task.checkCancellation()
        guard try currentNote() == identity, try settledIndex() == initial else {
            throw WorkspaceFileError.externalChange
        }
        return result
    }

    /// The lock covers just the small index and pending markers. A concurrent write invalidates the sample.
    private func settledIndex() throws -> Data? {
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

    private func currentNote() throws -> LocalVersionIdentity? {
        try Task.checkCancellation()
        let file = try workspaceFileURL(root: store.root, path: path)
        var result: Result<LocalVersionIdentity?, Error>?
        var error: NSError?
        NSFileCoordinator().coordinate(readingItemAt: file, options: [], error: &error) { url in
            result = Result {
                try ListNoteReadback.requireIndexed(path, in: store.root)
                var names = DirectoryNames()
                try names.requireSpelling(of: path, in: store.root)
                let identity = LocalVersionIdentity(url)
                guard url.standardizedFileURL == file.standardizedFileURL,
                      try LocalVersionFile.read(url, limit: source.count) == source,
                      LocalVersionIdentity(url) == identity else {
                    throw WorkspaceFileError.externalChange
                }
                return identity
            }
        }
        if let error { throw error }
        guard let result else { throw WorkspaceFileError.coordinationFailed }
        return try result.get()
    }
}
