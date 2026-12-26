import Foundation

/// A path is not proof of ownership. Check replacement and in-place edits
/// independently before rolling a failed installation back into private storage.
struct LocalEntryIdentity: Codable, Equatable {
    let volume: UInt64
    let inode: UInt64
    let contents: WorkspaceEntryFingerprint

    init(_ url: URL) throws {
        let attributes = try FileManager.default.attributesOfItem(atPath: url.path)
        guard let volume = attributes[.systemNumber] as? NSNumber,
              let inode = attributes[.systemFileNumber] as? NSNumber,
              let contents = try workspaceEntryFingerprint(url) else { throw WorkspaceFileError.externalChange }
        self.volume = volume.uint64Value
        self.inode = inode.uint64Value
        self.contents = contents
    }
}

struct StagedLocalEntry {
    let staged: URL
    let installed: URL
    let identity: LocalEntryIdentity

    init(_ staged: URL, to installed: URL) throws {
        self.staged = staged
        self.installed = installed
        identity = try LocalEntryIdentity(staged)
    }

    init(_ staged: URL, to installed: URL, identity: LocalEntryIdentity) {
        self.staged = staged
        self.installed = installed
        self.identity = identity
    }

    func requireOwned() throws {
        guard try LocalEntryIdentity(installed) == identity else { throw WorkspaceFileError.externalChange }
    }

    func install() throws {
        let parent = installed.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: parent, withIntermediateDirectories: true)
        try requireWorkspaceMutationRoot(parent)
        try relocateWorkspaceEntry(staged, installed)
    }
}

/// The caller holds workspaceMutationLock through the primary catalog write.
/// No Files provider path or bookmark belongs in the user-visible vault.
struct LocalVaultInstallation {
    let config: VaultCatalogFile
    let vault: Vault

    func stage(from source: URL?) throws -> LocalInstallJournal {
        try Task.checkCancellation()
        let scratch = try workspaceFileURL(root: config.home, path: "tmp/" + UUID().uuidString)
        let manager = FileManager.default
        try manager.createDirectory(at: scratch.deletingLastPathComponent(), withIntermediateDirectories: true)
        try manager.createDirectory(at: scratch, withIntermediateDirectories: false)
        defer { try? manager.removeItem(at: scratch) }
        let prepared = try prepare(in: scratch, source: source)
        return try LocalInstallJournal(config: config, vault: vault, scratch: scratch, prepared: prepared)
    }

    func install(from source: URL?, publish: () throws -> Void) throws {
        let journal = try stage(from: source)
        defer { journal.retire() }
        let entries = journal.entries
        var installed: [StagedLocalEntry] = []
        do {
            for entry in entries {
                try Task.checkCancellation()
                try entry.install()
                installed.append(entry)
            }
            try Task.checkCancellation()
            try publish()
        } catch {
            guard !installed.isEmpty else { throw error }
            let primary = try durableLibrary()
            // A URL resolved before mkdir can lack the trailing directory slash.
            if installed.count == entries.count, primary.active?.id == vault.id,
               primary.active?.root.path == vault.root.path { return }
            try rollBack(installed, in: primary)
            throw error
        }
    }

    private func prepare(in scratch: URL, source: URL?) throws -> [StagedLocalEntry] {
        let copy = scratch.appending(path: "vault")
        guard let source else {
            try FileManager.default.createDirectory(at: copy, withIntermediateDirectories: false)
            return try [StagedLocalEntry(copy, to: vault.root)]
        }
        return try FolderOpenFailure.during(.importFolder) {
            let state = try bookmarkLocation()
            let catalog = try config.location("git-vaults.json").deletingLastPathComponent()
            let imports = try LocalInstallJournal.parent(home: config.home)
            try checkSource(source, outside: [vault.root, state.deletingLastPathComponent(), catalog, scratch, imports])
            let bookmark = scratch.appending(path: "bookmark")
            let session = LinkedWorkspaceSession(cache: copy, stateFile: bookmark)
            try session.connect(source: source)
            try Task.checkCancellation()
            _ = try WorkspaceFileIndex(root: copy).read()
            return try [StagedLocalEntry(bookmark, to: state), StagedLocalEntry(copy, to: vault.root)]
        }
    }

    private func bookmarkLocation() throws -> URL {
        let linked = try LinkedWorkspaceStore(home: config.home).session(vault.root.absoluteString)
        let path = "Library/Application Support/TolariaLinkedFolders/" + linked.stateFile.lastPathComponent
        let checked = try workspaceFileURL(root: config.home, path: path)
        guard checked.path == linked.stateFile.path else { throw WorkspaceFileError.invalidPath }
        return checked
    }

    private func checkSource(_ source: URL, outside locations: [URL]) throws {
        let provider = source.resolvingSymlinksInPath().pathComponents.map { $0.lowercased() }
        for destination in locations {
            let target = destination.resolvingSymlinksInPath().pathComponents.map { $0.lowercased() }
            if target.starts(with: provider) || provider.starts(with: target) {
                throw LinkedWorkspaceError.invalidState
            }
        }
    }

    private func durableLibrary() throws -> VaultLibrary {
        let bytes = try Data(contentsOf: config.location("git-vaults.json"))
        return try JSONDecoder().decode(VaultCatalog.self, from: bytes).library(home: config.home)
    }

    func rollBack(_ entries: [StagedLocalEntry], in library: VaultLibrary) throws {
        guard !library.vaults.contains(where: { $0.id == vault.id || $0.root.path == vault.root.path }),
              let last = entries.last else { throw WorkspaceFileError.externalChange }
        try coordinateWorkspaceRelocation(last.installed, last.staged) {
            for entry in entries { try entry.requireOwned() }
            for entry in entries.reversed() { try relocateWorkspaceEntry(entry.installed, entry.staged) }
        }
    }
}
