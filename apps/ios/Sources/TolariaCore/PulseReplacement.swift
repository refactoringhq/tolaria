import Foundation

/// The Git review is a source of text only. Bind the destination independently
/// to the indexed local file that was current before asking for confirmation.
struct PulseReplacement: Sendable {
    let path: String
    let replacement: VaultReplacement

    static func allows(source: String, path: String) -> Bool {
        source.utf8.count <= 32_000 && !source.utf8.contains(0) &&
            !source.hasPrefix("version https://git-lfs.github.com/spec/") &&
            LocalVersionSnapshot.allows(Note(path: path, source: source, modified: .distantPast))
    }

    init(current: Note, path: String, source: String, root: URL) throws {
        guard current.path.utf8.elementsEqual(path.utf8), !current.source.utf8.elementsEqual(source.utf8),
              LocalVersionSnapshot.allows(current), Self.allows(source: source, path: path) else {
            throw WorkspaceFileError.invalidPath
        }
        let vault = try WorkspaceDirectoryIdentity(root)
        var names = DirectoryNames()
        try names.requireSpelling(of: path, in: root)
        try ListNoteReadback.requireIndexed(path, in: root)
        let change = try VaultReplacement.Change(lines: [], note: current, content: source, in: root)
        try vault.requireMatch(root)
        replacement = VaultReplacement(root: vault, changes: [change])
        self.path = path
    }

    fileprivate func requirePublicDestination(in directory: URL) throws {
        let sensitive = try VaultUploadProtection(directory: directory).paths()
        let candidate = path.lowercased()
        guard !sensitive.contains(where: {
            let item = $0.lowercased()
            return candidate == item || candidate.hasPrefix(item + "/")
        }) else { throw WorkspaceFileError.externalChange }
        let sync = try workspaceFileURL(root: directory, path: "sync-draft.json")
        guard !FileManager.default.fileExists(atPath: sync.path) else { throw WorkspaceFileError.externalChange }
    }
}

extension VaultOperations {
    func restorePulse(
        _ request: PulseReplacement, beforePublish: @Sendable () throws -> Void = {}
    ) throws -> VaultChange {
        try workspaceMutationLock.withLock {
            try Task.checkCancellation()
            let directory = try VaultOperationHistory.location(root: root, home: home)
            try request.requirePublicDestination(in: directory)
            let review = request.replacement
            do {
                return try coordinate { history in
                    try history.submit(tracking: true, id: review.id) { record in
                        let plan = try review.stagedPlan(for: [request.path], in: history.store.root, record: record)
                        try plan.bindLocalVersion(review.changes.first?.identity, id: review.id, directory: directory)
                        try beforePublish()
                        return plan
                    }
                }
            } catch let pending as InterruptedSubmission {
                guard pending.record == review.id else { throw pending }
                return try recover()
            }
        }
    }

    func verifyPulse(_ request: PulseReplacement) throws {
        try workspaceMutationLock.withLock {
            let directory = try VaultOperationHistory.location(root: root, home: home)
            let history = try VaultHistoryState.read(from: workspaceFileURL(root: directory, path: "history.json"))
            let id = request.replacement.id
            guard history.pending == nil, history.draft == nil, history.purge == nil,
                  history.undo.last == id else { throw WorkspaceFileError.externalChange }
            try request.replacement.root.requireMatch(root)
            let folder = try workspaceFileURL(root: directory, path: id.uuidString)
            let file = try workspaceFileURL(root: root, path: request.path)
            guard let archive = try ReplacementRecovery(record: folder), let pair = archive.entries.first,
                  let change = request.replacement.changes.first, pair.original == change.identity,
                  pair.revised.matchesTransfer(at: file),
                  try LocalVersionFile.read(file, limit: 32_000) == change.revision.after,
                  pair.revised.matchesTransfer(at: file) else { throw WorkspaceFileError.externalChange }
        }
    }
}
