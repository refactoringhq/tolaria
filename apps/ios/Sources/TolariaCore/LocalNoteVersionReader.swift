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
        let index = EditHistoryIndex(store: store, directory: directory)
        let initial = try index.settledIndex()
        let ids = try initial.map { try VaultOperationHistory.settledUndoIDs(in: $0) } ?? []
        guard let identity = try currentNote() else { return LocalNoteHistory(versions: [], partial: true) }
        guard !ids.isEmpty else { return LocalNoteHistory(versions: [], partial: false) }
        let chain = LocalVersionChain(path: path, source: source, identity: identity)
        let result = try chain.previous(in: directory, undo: ids)
        try Task.checkCancellation()
        guard try currentNote() == identity, try index.settledIndex() == initial else {
            throw WorkspaceFileError.externalChange
        }
        return result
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
