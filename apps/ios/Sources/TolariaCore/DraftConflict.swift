import Foundation

struct DraftConflict {
    let store: WorkspaceTextRecovery
    let home: URL

    /// A replay could replace the external version or fail before the newest draft reaches disk.
    /// Create and verify a distinct file first. Never claim completion of the original request.
    func preserve(_ draft: DraftBuffer, session: UUID? = nil) throws -> Note {
        workspaceMutationLock.lock()
        defer { workspaceMutationLock.unlock() }
        try requireWorkspaceMutationRoot(store.root)
        let journal = try safeJournal()
        let pending = try matchingRecord(journal, draft: draft)
        let directory = try VaultOperationHistory.location(root: store.root, home: home)
        let transfer = try matchingTransfer(session: session, directory: directory)
        let destination = try newPath(for: draft.path)
        let files = CoordinatedWorkspaceFile(root: store.root)
        let data = Data(draft.text.utf8)
        let protection = try VaultUploadProtection(root: store.root, home: home)
        try protection.remember([destination])
        try files.write(destination, data: data, expectedRevision: nil)
        guard try files.read(destination).data == data else { throw WorkspaceFileError.externalChange }
        try retirePending(journal: journal, pending: pending, token: draft.retryToken,
                          directory: directory, transfer: transfer)
        return Note(path: destination, source: draft.text, modified: Date())
    }

    private func retirePending(
        journal: URL, pending: Data?, token: UUID?, directory: URL, transfer: URL?
    ) throws {
        if let pending {
            guard try Data(contentsOf: safeJournal()) == pending else { throw WorkspaceFileError.externalChange }
        }
        // Remove the transfer draft while the journal still gates startup recovery.
        if let transfer { try FileManager.default.removeItem(at: transfer) }
        if pending != nil { try FileManager.default.removeItem(at: journal) }
        if let token { try VaultOperationHistory.retireDraft(token, at: directory) }
    }

    private func matchingTransfer(session: UUID?, directory: URL) throws -> URL? {
        guard let session else { return nil }
        let file = try workspaceFileURL(root: directory, path: "sync-draft.json")
        do {
            let saved = try JSONDecoder().decode(TransferDraft.self, from: Data(contentsOf: file))
            guard saved.session == session else { throw WorkspaceFileError.externalChange }
            return file
        } catch CocoaError.fileReadNoSuchFile {
            return nil
        }
    }

    private func safeJournal() throws -> URL {
        let relative = "Library/Application Support/TolariaWorkspaceWrites/" + store.journal.lastPathComponent
        let journal = try workspaceFileURL(root: home, path: relative)
        guard journal.standardizedFileURL == store.journal.standardizedFileURL,
              !FileManager.default.fileExists(atPath: journal.appendingPathExtension("entry").path)
        else { throw WorkspaceFileError.externalChange }
        return journal
    }

    private func matchingRecord(_ journal: URL, draft: DraftBuffer) throws -> Data? {
        do {
            let bytes = try Data(contentsOf: journal)
            let pending = try WorkspaceTextRecord.read(bytes)
            guard draft.owns(pending) else { throw WorkspaceFileError.externalChange }
            return bytes
        } catch CocoaError.fileReadNoSuchFile {
            return nil
        }
    }

    private func newPath(for path: String) throws -> String {
        let file = path as NSString
        let stem = (file.lastPathComponent as NSString).deletingPathExtension
        let base = String(stem.unicodeScalars.prefix(42))
        let copy = base + "-conflict-" + UUID().uuidString.lowercased() + ".md"
        let folder = file.deletingLastPathComponent
        guard !folder.isEmpty else { return copy }
        let parent = try workspaceFileURL(root: store.root, path: folder)
        var directory: ObjCBool = false
        let exists = FileManager.default.fileExists(atPath: parent.path, isDirectory: &directory)
        return exists && directory.boolValue ? folder + "/" + copy : copy
    }
}
