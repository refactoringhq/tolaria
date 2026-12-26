import Foundation

/// A stage becomes durable before either item is visible. The private
/// receipt has identities only. Public paths are derived from the app ID.
struct LocalInstallJournal {
    private static let directory = "Library/Application Support/TolariaLocalImports"
    private struct Receipt: Codable, Equatable {
        let version: Int
        let id: String
        let primary: LocalEntryIdentity?
        let copy: LocalEntryIdentity
        let grant: LocalEntryIdentity?
    }

    let folder: URL
    let entries: [StagedLocalEntry]
    private let config: VaultCatalogFile
    private let issued: Receipt

    static func parent(home: URL) throws -> URL {
        try workspaceFileURL(root: home, path: directory)
    }

    init(config: VaultCatalogFile, vault: Vault, scratch: URL, prepared: [StagedLocalEntry]) throws {
        guard let copy = prepared.last else { throw WorkspaceFileError.invalidPath }
        let primary = try config.location("git-vaults.json")
        let receipt = Receipt(version: 1, id: vault.id, primary: try? LocalEntryIdentity(primary),
                              copy: copy.identity, grant: prepared.count == 2 ? prepared.first?.identity : nil)
        let parent = try Self.parent(home: config.home)
        let destination = try workspaceFileURL(root: parent, path: vault.id)
        try self.init(config: config, folder: destination, vault: vault, receipt: receipt)
        guard entries.map(\.installed.path) == prepared.map(\.installed.path) else {
            throw WorkspaceFileError.invalidPath
        }
        try JSONEncoder().encode(receipt).write(to: scratch.appending(path: "pending.json"), options: .atomic)
        try FileManager.default.createDirectory(at: parent, withIntermediateDirectories: true)
        try relocateWorkspaceEntry(scratch, destination)
    }

    private init(config: VaultCatalogFile, folder: URL, vault: Vault, receipt: Receipt) throws {
        self.config = config
        issued = receipt
        self.folder = folder
        var items: [StagedLocalEntry] = []
        if let grant = receipt.grant {
            let state = try LocalBookmark(home: config.home, vault: vault)
            let path = try workspaceFileURL(root: folder, path: "bookmark")
            items.append(StagedLocalEntry(path, to: state.file, identity: grant))
        }
        let path = try workspaceFileURL(root: folder, path: "vault")
        items.append(StagedLocalEntry(path, to: vault.root, identity: receipt.copy))
        entries = items
    }

    /// Retire the entire stage atomically so a later launch cannot replay
    /// part of it. A terminated cleanup leaves only disposable temporary data.
    func retire() {
        let manager = FileManager.default
        do {
            try verifyPrivateStage()
            let trash = try workspaceFileURL(root: config.home, path: "tmp/" + UUID().uuidString)
            try manager.createDirectory(at: trash.deletingLastPathComponent(), withIntermediateDirectories: true)
            try relocateWorkspaceEntry(folder, trash)
            try manager.removeItem(at: trash)
        } catch {
            // Retain anything we cannot account for and prevent another
            // attempt from acting on a later replacement at the public path.
            if let file = try? workspaceFileURL(root: folder, path: "pending.json") {
                let name = "retained-" + UUID().uuidString + ".json"
                try? relocateWorkspaceEntry(file, folder.appending(path: name))
            }
        }
    }

    private func verifyPrivateStage() throws {
        let marker = try workspaceFileURL(root: folder, path: "pending.json")
        let current = try JSONDecoder().decode(Receipt.self, from: Data(contentsOf: marker))
        guard current == issued else { throw WorkspaceFileError.externalChange }
        var allowed = Set(["pending.json"])
        for entry in entries where try isStaged(entry) {
            allowed.insert(entry.staged.lastPathComponent)
        }
        let names = try FileManager.default.contentsOfDirectory(atPath: folder.path)
        guard Set(names) == allowed else { throw WorkspaceFileError.externalChange }
    }

    private func isStaged(_ entry: StagedLocalEntry) throws -> Bool {
        guard FileManager.default.fileExists(atPath: entry.staged.path) else { return false }
        guard try LocalEntryIdentity(entry.staged) == entry.identity else { throw WorkspaceFileError.externalChange }
        return true
    }

    /// Run once on opening a workspace, never on a nested catalog read made
    /// by the in-flight publisher. An unreadable record is not consent to erase.
    static func resume(_ config: VaultCatalogFile) {
        guard let parent = try? parent(home: config.home),
              let names = try? FileManager.default.contentsOfDirectory(atPath: parent.path) else { return }
        for id in names where LocalCopyApproval.isCopy(id) {
            try? recover(id, in: parent, config: config)
        }
    }

    private static func recover(_ id: String, in parent: URL, config: VaultCatalogFile) throws {
        let folder = try workspaceFileURL(root: parent, path: id)
        let marker = try workspaceFileURL(root: folder, path: "pending.json")
        let receipt = try JSONDecoder().decode(Receipt.self, from: Data(contentsOf: marker))
        guard receipt.version == 1, receipt.id == id else { throw WorkspaceFileError.invalidPath }
        let record = VaultRecord(id: id, label: id, directory: "Local Vaults/" + id)
        let vault = try record.resolve(home: config.home, git: false)
        let pending = try LocalInstallJournal(config: config, folder: folder, vault: vault, receipt: receipt)
        defer { pending.retire() }
        let primary = try config.location("git-vaults.json")
        guard let before = receipt.primary, try LocalEntryIdentity(primary) == before else { return }
        let data = try Data(contentsOf: primary)
        let catalog = try JSONDecoder().decode(VaultCatalog.self, from: data)
        let library = try catalog.library(home: config.home)
        guard !library.vaults.contains(where: { $0.id == id || $0.root.path == vault.root.path }) else { return }
        let installed = try pending.installedPrefix()
        guard !installed.isEmpty else { return }
        try LocalVaultInstallation(config: config, vault: vault).rollBack(installed, in: library)
    }

    /// A crash can also interrupt rollback. In either direction the public
    /// items form a prefix, followed by entries still in the private stage.
    private func installedPrefix() throws -> [StagedLocalEntry] {
        var prefix: [StagedLocalEntry] = []
        for (index, entry) in entries.enumerated() {
            // A staged entry was never installed or was already restored.
            // A collision at that one's public path belongs to somebody else.
            if try isStaged(entry) { continue }
            guard prefix.count == index else { throw WorkspaceFileError.externalChange }
            try entry.requireOwned()
            prefix.append(entry)
        }
        return prefix
    }
}
