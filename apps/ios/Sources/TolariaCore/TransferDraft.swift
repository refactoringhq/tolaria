import Foundation

/// While a remote operation owns the checkout, persist keystrokes outside
/// that tree. Only the owning session may update or retire the pending file.
struct TransferDraft: Codable {
    /// The editor can queue a new write while waiting for the disk actor to clear the old one.
    struct Pending {
        private(set) var version: UUID?
        var exists: Bool { version != nil }

        mutating func beginWrite() { version = UUID() }

        mutating func didClear(_ cleared: UUID) {
            guard version == cleared else { return }
            version = nil
        }
    }

    let path: String
    let original: String
    let text: String
    let session: UUID

    static func supersedes(_ edit: VaultRevision, in directory: URL) throws -> Bool {
        let file = try workspaceFileURL(root: directory, path: "sync-draft.json")
        do {
            let saved = try JSONDecoder().decode(Self.self, from: Data(contentsOf: file))
            return saved.path == edit.path && Data(saved.original.utf8) == edit.before
        } catch CocoaError.fileReadNoSuchFile { return false }
    }
}

extension VaultDisk {
    private var transferDirectory: URL {
        get throws { try VaultOperationHistory.location(root: root, home: home) }
    }

    private var transferFile: URL {
        get throws { try workspaceFileURL(root: transferDirectory, path: "sync-draft.json") }
    }

    private func deferred() throws -> TransferDraft? {
        do {
            return try JSONDecoder().decode(TransferDraft.self, from: Data(contentsOf: transferFile))
        } catch CocoaError.fileReadNoSuchFile { return nil }
    }

    func deferWrite(path: String, original: String, text: String, session: UUID) throws {
        let draft = TransferDraft(path: path, original: original, text: text, session: session)
        try validateDeferred(draft)
        try FileManager.default.createDirectory(at: transferDirectory, withIntermediateDirectories: true)
        try JSONEncoder().encode(draft).write(to: transferFile, options: .atomic)
    }

    private func validateDeferred(_ draft: TransferDraft) throws {
        guard let prior = try deferred() else { return }
        guard prior.session == draft.session, prior.path == draft.path else { throw WorkspaceFileError.externalChange }
        if prior.original.utf8.elementsEqual(draft.original.utf8) { return }
        // Advance the baseline only after those exact bytes reached disk.
        let current = try read(draft.path)
        guard current.utf8.elementsEqual(draft.original.utf8) else { throw WorkspaceFileError.externalChange }
    }

    func clearDeferred(session: UUID) throws {
        guard let draft = try deferred() else { return }
        guard draft.session == session else { throw WorkspaceFileError.externalChange }
        try FileManager.default.removeItem(at: transferFile)
    }

    func resumeDeferred(after recovered: VaultChange, recording ledger: SyncReplayLedger? = nil) throws -> VaultChange {
        guard let draft = try deferred() else { return recovered }
        guard draft.path.isMarkdownPath else { throw WorkspaceFileError.invalidPath }
        let change = try reconcile(draft, with: recovered)
        try workspaceMutationLock.withLock {
            _ = try ledger?.prepare(change.changedPaths)
            try clearDeferred(session: draft.session)
        }
        return change
    }

    private func reconcile(_ draft: TransferDraft, with recovered: VaultChange) throws -> VaultChange {
        let url = try workspaceFileURL(root: root, path: draft.path)
        let current = try FileManager.default.fileExists(atPath: url.path) ? Data(contentsOf: url) : nil
        let text = Data(draft.text.utf8)
        if current == text { return recovered.including([draft.path]) }
        if current == Data(draft.original.utf8) {
            let change = try save(DraftWrite(path: draft.path, content: draft.text, expected: draft.original))
            return change.including(recovered.changedPaths)
        }
        let copy = try DraftRescue.restore(text, token: draft.session, root: root, directory: transferDirectory)
        return recovered.including([copy])
    }
}

private extension VaultChange {
    func including(_ paths: Set<String>) -> Self {
        Self(moved: moved, deleted: deleted, changedPaths: changedPaths.union(paths),
             canUndo: canUndo, canRedo: canRedo, preferencesUpdated: preferencesUpdated)
    }
}
