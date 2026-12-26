import Foundation

/// A download may own files outside its Git working tree. Stage them privately
/// under the same lock as edits. The catalog is the commit point for removal.
struct CheckoutCleanup {
    let config: VaultCatalogFile
    private let parent = "Library/Application Support/TolariaRemovals"

    func remove(_ vault: Vault, publishing catalog: VaultCatalog) throws {
        try Task.checkCancellation()
        let copy = try DownloadedFiles(vault: vault, home: config.home)
        try copy.requireSettled()
        let folder = try workspaceFileURL(root: config.home, path: parent + "/" + vault.id)
        let manager = FileManager.default
        try manager.createDirectory(at: folder.deletingLastPathComponent(), withIntermediateDirectories: true)
        try manager.createDirectory(at: folder, withIntermediateDirectories: false)
        do {
            try copy.stage(in: folder)
            try Task.checkCancellation()
            try config.publish(catalog)
        } catch {
            // Read the durable state even if the last publish step failed.
            let persisted = try config.read()
            guard persisted?.vaults.contains(where: { $0.id == vault.id }) == false else { throw error }
            return
        }
        try erase(folder, id: vault.id)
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
            if let record = catalog.vaults.first(where: { $0.id == id }) {
                let vault = try record.resolve(home: config.home, git: true)
                try DownloadedFiles(vault: vault, home: config.home).restore(from: folder)
            } else {
                try erase(folder, id: id)
            }
        }
    }

    private func erase(_ folder: URL, id: String) throws {
        // A stale backup must never authorize erasure or resurrect the listing.
        let bytes = try Data(contentsOf: config.location("git-vaults.json"))
        let primary = try JSONDecoder().decode(VaultCatalog.self, from: bytes)
        let library = try primary.library(home: config.home)
        guard !library.vaults.contains(where: { $0.id == id }) else { throw WorkspaceFileError.externalChange }
        try bytes.write(to: config.location("git-vaults.json.backup"), options: .atomic)
        try recordRemoval(id)
        try FileManager.default.removeItem(at: folder)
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

    private func recordRemoval(_ id: String) throws {
        let directory = try receiptDirectory
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try Data(id.utf8).write(to: receipt(id), options: .atomic)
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
                guard try Data(contentsOf: file) == Data(id.utf8) else { throw WorkspaceFileError.invalidPath }
                let checkout = try workspaceFileURL(root: config.home, path: "Documents/Git Vaults/" + id)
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
            guard try Data(contentsOf: file) == Data(id.utf8) else { throw WorkspaceFileError.invalidPath }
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
        try requireWorkspaceMutationRoot(vault.root.appendingPathComponent(".git", isDirectory: true))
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
        return try [
            ("checkout", vault.root), ("history", history),
            ("receipt", safeRecord(store.receipt)), ("entry", safeRecord(entry.receipt)),
            ("removed", safeRecord(entry.journal.appendingPathExtension("removed"), directoryAllowed: true)),
            ("preview", workspaceFileURL(root: home, path: relative))
        ]
    }

    func stage(in folder: URL) throws {
        for (name, source) in try locations() {
            if name == "preview", StartupCache(home: home).read(vault) == nil { continue }
            if name != "checkout", !FileManager.default.fileExists(atPath: source.path) { continue }
            try relocateWorkspaceEntry(source, workspaceFileURL(root: folder, path: name))
        }
    }

    func restore(from folder: URL) throws {
        for (name, destination) in try locations().reversed() {
            let item = try workspaceFileURL(root: folder, path: name)
            guard FileManager.default.fileExists(atPath: item.path) else { continue }
            let parent = destination.deletingLastPathComponent()
            try FileManager.default.createDirectory(at: parent, withIntermediateDirectories: true)
            try relocateWorkspaceEntry(item, destination)
        }
        guard try FileManager.default.contentsOfDirectory(atPath: folder.path).isEmpty else {
            throw WorkspaceFileError.externalChange
        }
        try FileManager.default.removeItem(at: folder)
    }
}
