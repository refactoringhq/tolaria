import Foundation

/// A preview is an authorization for a specific file, not just its name and text.
struct LocalVersionSnapshot: Sendable {
    let current: Note
    let history: LocalNoteHistory
    fileprivate let root: WorkspaceDirectoryIdentity
    fileprivate let identity: LocalVersionIdentity?

    static func allows(_ note: Note) -> Bool {
        note.path.isMarkdownPath && !note.invalidFrontmatter && !note.isAttachment &&
            !note.displaysAsSheet && !TypeName(note.type).isDefinition && note.source.utf8.count <= 1024 * 1024
    }

    fileprivate func plan(
        _ version: LocalNoteVersion, in vault: URL, record: URL, id: UUID
    ) throws -> VaultOperationPlan {
        try root.requireMatch(vault)
        let directory = record.deletingLastPathComponent()
        let prior = try verified(version, in: directory)
        let restored = Note(path: current.path, source: prior.source, modified: .distantPast)
        guard Self.allows(current), Self.allows(restored) else { throw WorkspaceFileError.invalidPath }
        var plan = VaultOperationPlan()
        plan.relocationRoot = root
        plan.edits = [VaultRevision(note: current, content: prior.source, path: current.path)]
        try plan.stageReplacement(in: vault, record: record)
        try plan.bindLocalVersion(identity, id: id, directory: directory)
        return plan
    }

    /// Rebuild the chain from the settled index while holding the writer lock.
    /// The selected revision must still belong to this exact file.
    private func verified(_ version: LocalNoteVersion, in directory: URL) throws -> LocalNoteVersion {
        guard let identity, history.versions.contains(where: {
            $0.id == version.id && $0.source.utf8.elementsEqual(version.source.utf8)
        }) else { throw WorkspaceFileError.externalChange }
        let chain = LocalVersionChain(path: current.path, source: Data(current.source.utf8), identity: identity)
        let latest = try chain.previous(in: directory, undo: Self.index(in: directory))
        guard let prior = latest.versions.first(where: { $0.id == version.id }),
              prior.source.utf8.elementsEqual(version.source.utf8),
              !prior.source.utf8.elementsEqual(current.source.utf8) else { throw WorkspaceFileError.externalChange }
        return prior
    }

    fileprivate static func index(in directory: URL) throws -> [UUID] {
        let transfer = try workspaceFileURL(root: directory, path: "sync-draft.json")
        let file = try workspaceFileURL(root: directory, path: "history.json")
        guard !FileManager.default.fileExists(atPath: transfer.path),
              let data = try LocalVersionFile.read(file, limit: 2 * 1024 * 1024) else {
            throw WorkspaceFileError.externalChange
        }
        return try VaultOperationHistory.settledUndoIDs(in: data)
    }
}

extension VaultOperationPlan {
    // The pair is known before publication. The history index makes its proof
    // visible only after a verified exchange, including on interrupted replay.
    func bindLocalVersion(_ identity: LocalVersionIdentity?, id: UUID, directory: URL) throws {
        guard edits.count == 1, let pair = replacement?.entries.first, pair.original == identity,
              try JSONEncoder().encode(self).count <= 2 * 1024 * 1024 else { throw WorkspaceFileError.externalChange }
        let proof = LocalVersionProof(record: id, before: pair.original, after: pair.revised)
        let destination = try LocalVersionProof.file(id, in: directory)
        try JSONEncoder().encode(proof).write(to: destination, options: .withoutOverwriting)
    }
}

extension VaultOperations {
    nonisolated func localVersionSnapshot(for note: Note) async throws -> LocalVersionSnapshot {
        let vault = try managedWorkspaceText(root.absoluteString, home: home).root
        let directory = try WorkspaceDirectoryIdentity(vault)
        let file = try workspaceFileURL(root: vault, path: note.path)
        let identity = LocalVersionIdentity(file)
        let history = try await localVersions(for: note)
        try directory.requireMatch(vault)
        guard LocalVersionIdentity(file) == identity else { throw WorkspaceFileError.externalChange }
        return LocalVersionSnapshot(current: note, history: history, root: directory, identity: identity)
    }

    func restoreVersion(
        _ version: LocalNoteVersion, from snapshot: LocalVersionSnapshot, id: UUID
    ) throws -> VaultChange {
        try Task.checkCancellation()
        return try coordinate { history in
            try history.submit(tracking: true, id: id) { record in
                try snapshot.plan(version, in: history.store.root, record: record, id: id)
            }
        }
    }

    func verifyRestoredVersion(_ version: LocalNoteVersion, from snapshot: LocalVersionSnapshot, id: UUID) throws {
        try workspaceMutationLock.withLock {
            let vault = try managedWorkspaceText(root.absoluteString, home: home).root
            try snapshot.root.requireMatch(vault)
            let directory = try VaultOperationHistory.location(root: root, home: home)
            let path = snapshot.current.path
            var names = DirectoryNames()
            try names.requireSpelling(of: path, in: vault)
            try ListNoteReadback.requireIndexed(path, in: vault)
            let file = try workspaceFileURL(root: vault, path: path)
            let url = try LocalVersionProof.file(id, in: directory)
            guard try LocalVersionSnapshot.index(in: directory).last == id,
                  let bytes = try LocalVersionFile.read(url, limit: 1024),
                  let proof = try? JSONDecoder().decode(LocalVersionProof.self, from: bytes),
                  proof.record == id, proof.before == snapshot.identity, proof.after.matchesTransfer(at: file),
                  try LocalVersionFile.read(file, limit: version.source.utf8.count) == Data(version.source.utf8),
                  proof.after.matchesTransfer(at: file) else { throw WorkspaceFileError.externalChange }
        }
    }
}
