import Foundation

/// A blocked, single-note editor save. The choice expires if either side changes.
struct StartupDraftConflict: Equatable, Sendable {
    let path: String
    private let vault: Vault
    private let journal: Data
    private let external: Data?
    private let staged: Copy
    private let deferred: Copy?

    private struct Copy: Equatable, Sendable {
        let token: UUID
        let bytes: Data
    }

    static func read(vault: Vault, home: URL) throws -> Self {
        try workspaceMutationLock.withLock {
            let store = try managedWorkspaceText(vault.root.absoluteString, home: home)
            try requireWorkspaceMutationRoot(store.root)
            let file = try journalURL(store, home: home)
            let data = try Data(contentsOf: file)
            let record = try WorkspaceTextRecord.read(data)
            guard record.entries.count == 1, let entry = record.entries.first, entry.path.isMarkdownPath,
                  let id = record.identifier, let token = UUID(uuidString: id), token.uuidString == id else {
                throw WorkspaceTextRecoveryError.invalidRecord
            }
            let directory = try VaultOperationHistory.location(root: store.root, home: home)
            let edit = try VaultOperationHistory.stagedDraft(token, at: directory)
            guard entry.path.utf8.elementsEqual(edit.path.utf8), entry.content == edit.after,
                  entry.before == textRecoveryDigest(edit.before) else { throw WorkspaceFileError.externalChange }
            let current = try currentBytes(entry.path, root: store.root)
            guard current != edit.before, current != edit.after else { throw WorkspaceFileError.externalChange }
            let deferred = try transfer(edit, directory: directory)
            return Self(path: entry.path, vault: vault, journal: data, external: current,
                        staged: Copy(token: token, bytes: edit.after), deferred: deferred)
        }
    }

    func keepBoth(home: URL, afterPreservation: () throws -> Void = {}) throws {
        try workspaceMutationLock.withLock {
            try validate(home)
            let directory = try VaultOperationHistory.location(root: vault.root, home: home)
            let lastCopy = try preserveCopies(home: home, directory: directory)
            try afterPreservation()
            try validate(home)
            let store = try managedWorkspaceText(vault.root.absoluteString, home: home)
            let file = try Self.journalURL(store, home: home)
            // Until the last removal, the journal still blocks opening. Never
            // leave a transfer draft free to replay over the external version.
            if let deferred {
                let transfer = try workspaceFileURL(root: directory, path: "sync-draft.json")
                try retire(transfer, verifying: lastCopy, bytes: deferred.bytes)
            }
            try FileManager.default.removeItem(at: file)
        }
    }

    // Files can modify the vault while recovery is running. Hold the read
    // coordination until the private transfer record has been removed.
    private func retire(_ transfer: URL, verifying path: String, bytes: Data) throws {
        let url = try workspaceFileURL(root: vault.root, path: path)
        var problem: NSError?
        var outcome: Result<Void, Error>?
        NSFileCoordinator().coordinate(readingItemAt: url, options: [], error: &problem) { coordinated in
            outcome = Result {
                let current = try workspaceFileURL(root: vault.root, path: path)
                guard current.standardizedFileURL == coordinated.standardizedFileURL,
                      try Data(contentsOf: coordinated) == bytes else { throw WorkspaceFileError.externalChange }
                try FileManager.default.removeItem(at: transfer)
            }
        }
        if let problem { throw problem }
        guard let outcome else { throw WorkspaceFileError.coordinationFailed }
        try outcome.get()
    }

    private func preserveCopies(home: URL, directory: URL) throws -> String {
        // A transfer can precede or follow the staged write. Matching preimages
        // alone cannot establish the order, so preserve every distinct draft.
        var copies = [staged]
        if let deferred, deferred.bytes != staged.bytes { copies.append(deferred) }
        let paths = try copies.map {
            try DraftRescue.restore($0.bytes, token: $0.token, root: vault.root, directory: directory)
        }
        let linked = try LinkedWorkspaceStore(home: home).session(vault.root.absoluteString).isLinked
        if linked || vault.repositoryURL != nil {
            _ = try SyncReplayLedger(vault: vault, home: home).prepare(Set(paths))
        }
        guard let last = paths.last else { throw WorkspaceFileError.externalChange }
        return last
    }

    private func validate(_ home: URL) throws {
        guard try VaultCatalogFile(home: home).read()?.library(home: home).active == vault,
              try Self.read(vault: vault, home: home) == self else { throw WorkspaceFileError.externalChange }
    }

    private static func journalURL(_ store: WorkspaceTextRecovery, home: URL) throws -> URL {
        let relative = "Library/Application Support/TolariaWorkspaceWrites/" + store.journal.lastPathComponent
        let file = try workspaceFileURL(root: home, path: relative)
        guard file == store.journal, !FileManager.default.fileExists(atPath: file.appendingPathExtension("entry").path)
        else { throw WorkspaceFileError.externalChange }
        if FileManager.default.fileExists(atPath: store.receipt.path) {
            let receipt = try workspaceFileURL(root: home, path: relative + ".completed")
            let completed = try CompletedWorkspaceText.read(Data(contentsOf: receipt))
            let pending = try WorkspaceTextRecord.read(Data(contentsOf: file))
            guard completed.identifier != pending.identifier else { throw WorkspaceFileError.externalChange }
        }
        return file
    }

    private static func currentBytes(_ path: String, root: URL) throws -> Data? {
        do {
            return try CoordinatedWorkspaceFile(root: root).read(path).data
        } catch CocoaError.fileReadNoSuchFile {
            return nil
        }
    }

    private static func transfer(_ edit: VaultRevision, directory: URL) throws -> Copy? {
        let file = try workspaceFileURL(root: directory, path: "sync-draft.json")
        do {
            let saved = try JSONDecoder().decode(TransferDraft.self, from: Data(contentsOf: file))
            guard saved.path.utf8.elementsEqual(edit.path.utf8), Data(saved.original.utf8) == edit.before else {
                throw WorkspaceFileError.externalChange
            }
            return Copy(token: saved.session, bytes: Data(saved.text.utf8))
        } catch CocoaError.fileReadNoSuchFile {
            return nil
        }
    }
}
