import Foundation

/// A download may own files outside its Git working tree. Stage them privately
/// under the same lock as edits. The catalog is the commit point for removal.
struct CheckoutCleanup {
    let config: VaultCatalogFile
    private let parent = "Library/Application Support/TolariaRemovals"

    func remove(_ vault: Vault, publishing catalog: VaultCatalog, approval: LocalCopyApproval? = nil) throws {
        if vault.repositoryURL == nil, approval?.vault != vault { throw WorkspaceFileError.invalidPath }
        let target = RemovalTarget(vault)
        try Task.checkCancellation()
        let copy = try DownloadedFiles(vault: vault, home: config.home)
        try copy.requireSettled()
        let folder = try workspaceFileURL(root: config.home, path: parent + "/" + vault.id)
        let manager = FileManager.default
        try manager.createDirectory(at: folder.deletingLastPathComponent(), withIntermediateDirectories: true)
        try manager.createDirectory(at: folder, withIntermediateDirectories: false)
        do {
            try target.mark(folder, identity: approval?.folder)
            let commit = {
                // A coordinated Files writer may finish while we wait.
                try Task.checkCancellation()
                if let approval, try LocalEntryIdentity(vault.root) != approval.folder {
                    throw WorkspaceFileError.externalChange
                }
                try copy.stage(in: folder)
                try approval?.verifyStaged(in: folder)
                try Task.checkCancellation()
                try self.config.publish(catalog)
            }
            if approval != nil {
                try coordinateWorkspaceRelocation(vault.root, folder.appending(path: "checkout"), action: commit)
            } else {
                try commit()
            }
        } catch {
            // Read the durable state even if the last publish step failed.
            guard let persisted = try config.read(),
                  try target.original(in: persisted, home: config.home) == nil else { throw error }
            return
        }
        // Publication already made the removal durable. Stop showing the
        // old editor even if a receipt write fails. The private stage remains
        // discoverable by resume until the last cleanup step succeeds.
        try? erase(folder, target: target)
    }

    /// Called before returning any catalog to the UI, including after process death.
    func resume(_ catalog: VaultCatalog?) throws {
        let directory = try workspaceFileURL(root: config.home, path: parent)
        let manager = FileManager.default
        guard manager.fileExists(atPath: directory.path) else { return }
        for id in try manager.contentsOfDirectory(atPath: directory.path) {
            guard let catalog, id.range(of: #"^[a-z0-9-]{1,80}\z"#, options: .regularExpression) != nil else {
                throw WorkspaceFileError.invalidPath
            }
            let folder = try workspaceFileURL(root: directory, path: id)
            if try RemovalTarget.discardEmptyStage(folder) { continue }
            let target = try RemovalTarget(id: id, staged: folder)
            if let vault = try target.original(in: catalog, home: config.home) {
                try DownloadedFiles(vault: vault, home: config.home).restore(from: folder)
            } else {
                try erase(folder, target: target)
            }
        }
    }

    private func erase(_ folder: URL, target: RemovalTarget) throws {
        // A stale backup must never authorize erasure or resurrect the listing.
        let bytes = try Data(contentsOf: config.location("git-vaults.json"))
        let primary = try JSONDecoder().decode(VaultCatalog.self, from: bytes)
        guard try target.original(in: primary, home: config.home) == nil else {
            throw WorkspaceFileError.externalChange
        }
        try bytes.write(to: config.location("git-vaults.json.backup"), options: .atomic)
        // Both catalog copies agree. A private cleanup failure must not
        // prevent opening another vault. Retry the stage on the next read.
        try? finishErasure(folder, target: target)
    }

    private func finishErasure(_ folder: URL, target: RemovalTarget) throws {
        try recordRemoval(target)
        // Keep the type marker through every payload deletion so a restart
        // cannot reinterpret a partially erased local copy as a Git checkout.
        let manager = FileManager.default
        for name in try manager.contentsOfDirectory(atPath: folder.path) where name != "local.txt" {
            try manager.removeItem(at: workspaceFileURL(root: folder, path: name))
        }
        guard try RemovalTarget.discardEmptyStage(folder) else { throw WorkspaceFileError.externalChange }
    }
}

/// Sync history is a separate, serialized store. Leave an app-private receipt
/// until both of its durable copies no longer contain paths for this checkout.
extension CheckoutCleanup {
    private var receiptDirectory: URL {
        get throws {
            try workspaceFileURL(root: config.home, path: "Library/Application Support/TolariaRemovedCopies")
        }
    }

    private func receipt(_ id: String) throws -> URL {
        guard id.range(of: #"^[a-z0-9-]{1,80}\z"#, options: .regularExpression) != nil else {
            throw WorkspaceFileError.invalidPath
        }
        return try workspaceFileURL(root: receiptDirectory, path: id)
    }

    private func recordRemoval(_ target: RemovalTarget) throws {
        let directory = try receiptDirectory
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try target.receipt.write(to: receipt(target.id), options: .atomic)
    }

    func pendingRemovals() throws -> [String] {
        try workspaceMutationLock.withLock {
            let staged = try workspaceFileURL(root: config.home, path: parent)
            let directory = try receiptDirectory
            let manager = FileManager.default
            guard manager.fileExists(atPath: staged.path) || manager.fileExists(atPath: directory.path) else {
                return []
            }
            // Reading the catalog first resumes a crash between committing it
            // and writing the receipt. An unlisted vault alone proves nothing.
            guard let catalog = try config.read(), manager.fileExists(atPath: directory.path) else { return [] }
            let live = try Set(catalog.library(home: config.home).vaults.map(\.id))
            return try manager.contentsOfDirectory(atPath: directory.path).filter { id in
                let file = try receipt(id)
                let target = try RemovalTarget(id: id, data: Data(contentsOf: file))
                let checkout = try target.root(home: config.home)
                if live.contains(id) || manager.fileExists(atPath: checkout.path) {
                    try manager.removeItem(at: file)
                    return false
                }
                return true
            }
        }
    }

    func acknowledgeRemoval(_ id: String) throws {
        try workspaceMutationLock.withLock {
            let file = try receipt(id)
            guard FileManager.default.fileExists(atPath: file.path) else { return }
            _ = try RemovalTarget(id: id, data: Data(contentsOf: file))
            try FileManager.default.removeItem(at: file)
        }
    }
}

private struct DownloadedFiles {
    let vault: Vault
    let home: URL
    let history: URL
    let store: WorkspaceTextRecovery

    init(vault: Vault, home: URL) throws {
        self.vault = vault
        self.home = home
        history = try VaultOperationHistory.location(root: vault.root, home: home)
        store = try managedWorkspaceText(vault.root.absoluteString, home: home)
    }

    func requireSettled() throws {
        try requireWorkspaceMutationRoot(vault.root)
        if vault.repositoryURL != nil {
            try requireWorkspaceMutationRoot(vault.root.appendingPathComponent(".git", isDirectory: true))
            try LocalBookmark(home: home, vault: vault).requireIndependent(vault.root)
        } else {
            try LocalBookmark(home: home, vault: vault).requireSettled()
        }
        let draft = try workspaceFileURL(root: history, path: "sync-draft.json")
        let journals = try [store.journal, store.entryRecovery.journal].map { try safeRecord($0) } + [draft]
        guard !journals.contains(where: { FileManager.default.fileExists(atPath: $0.path) }) else {
            throw WorkspaceFileError.externalChange
        }
        try VaultOperationHistory.requireSettled(at: history)
        _ = try locations()
    }

    private func safeRecord(_ url: URL, directoryAllowed: Bool = false) throws -> URL {
        let path = "Library/Application Support/TolariaWorkspaceWrites/" + url.lastPathComponent
        let checked = try workspaceFileURL(root: home, path: path)
        guard checked.path == url.path else { throw WorkspaceFileError.invalidPath }
        if !directoryAllowed, FileManager.default.fileExists(atPath: checked.path),
           try checked.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile != true {
            throw WorkspaceFileError.invalidPath
        }
        return checked
    }

    private func locations() throws -> [(String, URL)] {
        let preview = StartupCache(home: home).url
        let relative = try managedWorkspaceRelativePath(preview.absoluteString, home: home)
        let entry = store.entryRecovery
        var files = try [
            ("checkout", vault.root), ("history", history),
            ("receipt", safeRecord(store.receipt)), ("entry", safeRecord(entry.receipt)),
            ("removed", safeRecord(entry.journal.appendingPathExtension("removed"), directoryAllowed: true)),
            ("preview", workspaceFileURL(root: home, path: relative))
        ]
        if vault.repositoryURL == nil {
            files.append(("bookmark", try LocalBookmark(home: home, vault: vault).file))
        }
        return files
    }

    func stage(in folder: URL) throws {
        for (name, source) in try locations() {
            if name == "preview", StartupCache(home: home).read(vault) == nil { continue }
            if name != "checkout", !FileManager.default.fileExists(atPath: source.path) { continue }
            try relocateWorkspaceEntry(source, workspaceFileURL(root: folder, path: name))
        }
    }

    func restore(from folder: URL) throws {
        let transfers = try locations().compactMap { name, destination -> (URL, URL)? in
            let item = try workspaceFileURL(root: folder, path: name)
            guard FileManager.default.fileExists(atPath: item.path) else { return nil }
            guard !FileManager.default.fileExists(atPath: destination.path) else {
                throw WorkspaceFileError.externalChange
            }
            return (item, destination)
        }
        // Check all destinations before restoring any of them, then restore
        // the directory before its grant. Each rename remains exclusive.
        for (item, destination) in transfers {
            if item.lastPathComponent == "bookmark" {
                try RemovalTarget.requireOriginal(vault.root, staged: folder)
            }
            let parent = destination.deletingLastPathComponent()
            try FileManager.default.createDirectory(at: parent, withIntermediateDirectories: true)
            try relocateWorkspaceEntry(item, destination)
        }
        guard try RemovalTarget.discardEmptyStage(folder) else { throw WorkspaceFileError.externalChange }
    }
}
