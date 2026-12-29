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
        try workspaceMutationLock.withLock {
            let draft = TransferDraft(path: path, original: original, text: text, session: session)
            try validateDeferred(draft)
            try FileManager.default.createDirectory(at: transferDirectory, withIntermediateDirectories: true)
            try JSONEncoder().encode(draft).write(to: transferFile, options: .atomic)
        }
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
        try workspaceMutationLock.withLock {
            guard let draft = try deferred() else { return }
            guard draft.session == session else { throw WorkspaceFileError.externalChange }
            try FileManager.default.removeItem(at: transferFile)
        }
    }

    func resumeDeferred(
        after recovered: VaultChange,
        recording ledger: SyncReplayLedger? = nil,
        afterStage: @escaping @Sendable (WorkspaceTextWriteStage) throws -> Void = { _ in }
    ) throws -> VaultChange {
        try workspaceMutationLock.withLock {
            guard let draft = try deferred() else { return recovered }
            guard draft.path.isMarkdownPath else { throw WorkspaceFileError.invalidPath }
            let change = try reconcile(draft, with: recovered, afterStage: afterStage)
            _ = try ledger?.prepare(change.changedPaths)
            try clearDeferred(session: draft.session)
            return change
        }
    }

    private func reconcile(
        _ draft: TransferDraft, with recovered: VaultChange,
        afterStage: @escaping @Sendable (WorkspaceTextWriteStage) throws -> Void
    ) throws -> VaultChange {
        let current = try currentBytes(at: draft.path)
        let text = Data(draft.text.utf8)
        if current == text { return recovered.including([draft.path]) }
        if current == Data(draft.original.utf8) {
            let write = DraftWrite(path: draft.path, content: draft.text, expected: draft.original)
            do {
                let change = try save(write, afterStage: afterStage)
                return recovered.combiningSave(change)
            } catch WorkspaceFileError.externalChange {
                try cleanupInterruptedDraft(write.token)
                if try currentBytes(at: draft.path) == text { return recovered.including([draft.path]) }
            }
        }
        let copy = try DraftRescue.restore(text, token: draft.session, root: root, directory: transferDirectory)
        return recovered.including([copy])
    }

    private func cleanupInterruptedDraft(_ token: UUID) throws {
        let directory = try transferDirectory
        guard (try? VaultOperationHistory.stagedDraft(token, at: directory)) != nil else {
            throw WorkspaceFileError.externalChange
        }
        let store = try managedWorkspaceText(root.absoluteString, home: home)
        if try completedReceipt(for: token, in: store) { throw WorkspaceFileError.externalChange }
        try removePendingJournal(for: token, in: store)
        try VaultOperationHistory.retireDraft(token, at: directory)
    }

    private func completedReceipt(for token: UUID, in store: WorkspaceTextRecovery) throws -> Bool {
        guard FileManager.default.fileExists(atPath: store.receipt.path) else { return false }
        return try CompletedWorkspaceText.read(Data(contentsOf: store.receipt)).identifier == token.uuidString
    }

    private func removePendingJournal(for token: UUID, in store: WorkspaceTextRecovery) throws {
        let relative = "Library/Application Support/TolariaWorkspaceWrites/" + store.journal.lastPathComponent
        let journal = try workspaceFileURL(root: home, path: relative)
        guard journal.standardizedFileURL == store.journal.standardizedFileURL,
              !FileManager.default.fileExists(atPath: journal.appendingPathExtension("entry").path) else {
            throw WorkspaceFileError.externalChange
        }
        let bytes: Data
        do {
            bytes = try Data(contentsOf: journal)
        } catch CocoaError.fileReadNoSuchFile {
            return
        }
        let pending = try WorkspaceTextRecord.read(bytes)
        guard pending.identifier == token.uuidString else { throw WorkspaceFileError.externalChange }
        try FileManager.default.removeItem(at: journal)
    }

    private func currentBytes(at path: String) throws -> Data? {
        do {
            return try CoordinatedWorkspaceFile(root: root).read(path).data
        } catch let error as NSError
            where error.domain == NSCocoaErrorDomain &&
            (error.code == NSFileReadNoSuchFileError || error.code == NSFileNoSuchFileError) {
            return nil
        }
    }
}

private extension VaultChange {
    func including(_ paths: Set<String>) -> Self {
        var updated = self
        updated.changedPaths.formUnion(paths)
        updated.clearPartialRefresh()
        return updated
    }

    func combiningSave(_ save: Self) -> Self {
        var updated = self
        updated.changedPaths.formUnion(save.changedPaths)
        updated.canUndo = save.canUndo
        updated.canRedo = save.canRedo
        updated.clearPartialRefresh()
        return updated
    }

    private mutating func clearPartialRefresh() {
        localFlags = []
        noteRemovalPaths = []
        singleRevision = nil
        submittedFlags = []
    }
}
