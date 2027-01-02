import Foundation

actor VaultStore {
    private let config: VaultCatalogFile
    private let starter: URL
    private let legacyLabel: String?
    private var replay = SyncReplay()

    init(home: URL, starter: URL, legacyLabel: String? = nil) {
        self.legacyLabel = legacyLabel
        config = VaultCatalogFile(home: home)
        self.starter = starter
    }

    func recoveredPaths(for vault: Vault) -> SyncReplay.Delivery {
        let captured = replay.consume(vault.root)
        // Opening can recover an operation or transfer draft after initial validation.
        // On read failure, keep the newer receipt for the next launch.
        let ledger = SyncReplayLedger(vault: vault, home: config.home)
        guard let latest = try? workspaceMutationLock.withLock({ try ledger.prepare([]) }) else { return captured }
        return SyncReplay.Delivery(paths: latest.paths, receipt: latest)
    }

    func start() throws -> VaultLibrary {
        try workspaceMutationLock.withLock {
            LocalInstallJournal.resume(config)
            let library = try load().library(home: config.home)
            VaultListStore.registerExisting(library.vaults, home: config.home)
            if let active = library.active { try validateRoot(active) }
            return library
        }
    }

    func select(_ id: String) throws -> VaultLibrary {
        try workspaceMutationLock.withLock {
            var catalog = try load()
            let library = try catalog.library(home: config.home)
            guard let selected = library.vaults.first(where: { $0.id == id }) else {
                throw CocoaError(.fileReadNoSuchFile)
            }
            try validateRoot(selected)
            catalog.activate(selected)
            try config.publish(catalog)
            return VaultLibrary(vaults: library.vaults, active: selected)
        }
    }

    func prepareSwitch(
        to vault: Vault, replacing prior: Vault?, link: NoteLink? = nil
    ) async throws -> VaultSwitch {
        let current = try workspaceMutationLock.withLock {
            let library = try load().library(home: config.home)
            guard library.vaults.contains(vault), prior == nil || library.active == prior else {
                throw WorkspaceFileError.externalChange
            }
            try validateRoot(vault)
            return library
        }
        let opening = try await VaultOpening.read(vault, home: config.home)
        let staged = VaultSwitch(target: vault, previous: current.active, opening: opening, link: link)
        try staged.validate(in: current)
        return staged
    }

    func select(_ staged: VaultSwitch, releasing: @MainActor () async throws -> Void) async throws -> VaultLibrary {
        let library = try workspaceMutationLock.withLock {
            var catalog = try load()
            let library = try catalog.library(home: config.home)
            try staged.validate(in: library)
            try Task.checkCancellation()
            catalog.activate(staged.target)
            try config.publish(catalog)
            return VaultLibrary(vaults: library.vaults, active: staged.target)
        }
        do {
            try Task.checkCancellation()
            try await releasing()
            return library
        } catch {
            try VaultOpening.restoreSelection(home: config.home, ifCurrent: staged.target, prior: staged.previous)
            throw error
        }
    }

    func create(name: String) throws -> VaultLibrary {
        let label = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let forbidden = CharacterSet(charactersIn: "/\\").union(.controlCharacters)
        guard !label.isEmpty, ![".", ".."].contains(label), label.rangeOfCharacter(from: forbidden) == nil else {
            throw WorkspaceFileError.invalidPath
        }
        return try workspaceMutationLock.withLock {
            try Task.checkCancellation()
            return try installLocal(label: label, source: nil, in: load())
        }
    }

    enum FolderSelection: Sendable {
        case existing(Vault)
        case created(VaultLibrary)
    }

    func openFolder(url: URL) throws -> FolderSelection {
        guard url.isFileURL, !url.lastPathComponent.isEmpty else { throw FolderOpenFailure(stage: .picker) }
        return try FolderOpenFailure.during(.catalog) {
            try workspaceMutationLock.withLock {
                try Task.checkCancellation()
                let catalog = try load()
                if let vault = try registeredFolder(url, in: catalog) { return .existing(vault) }
                return .created(try installLocal(label: url.lastPathComponent, source: url, in: catalog))
            }
        }
    }

    private func installLocal(label: String, source: URL?, in original: VaultCatalog) throws -> VaultLibrary {
        try restoreMissingPrimaryFromBackup()
        var catalog = original
        let identifier = "local-" + UUID().uuidString.lowercased()
        let entry = VaultRecord(id: identifier, label: label, directory: "Local Vaults/" + identifier)
        let vault = try entry.resolve(home: config.home, git: false)
        catalog.appendLocal(entry)
        try LocalVaultInstallation(config: config, vault: vault).install(from: source) {
            try config.publish(catalog)
        }
        return try catalog.library(home: config.home)
    }

    private func restoreMissingPrimaryFromBackup() throws {
        let primary = try config.location("git-vaults.json")
        guard !FileManager.default.fileExists(atPath: primary.path) else { return }
        let backup = try config.location("git-vaults.json.backup")
        guard FileManager.default.fileExists(atPath: backup.path) else { return }
        let bytes = try Data(contentsOf: backup)
        _ = try JSONDecoder().decode(VaultCatalog.self, from: bytes).library(home: config.home)
        try bytes.write(to: primary, options: .atomic)
    }

    private struct MatchedFolder {
        let vault: Vault
        let grant: LocalBookmark
        let stale: LinkedWorkspaceState?
    }

    private func matchingFolders(for source: URL, in library: VaultLibrary) throws -> [MatchedFolder] {
        try FolderOpenFailure.during(.importFolder) {
            try library.vaults.compactMap { vault in
                guard vault.repositoryURL == nil else { return nil }
                let grant = try LocalBookmark(home: config.home, vault: vault)
                switch try grant.match(source) {
                case .none: return nil
                case .current: return MatchedFolder(vault: vault, grant: grant, stale: nil)
                case .stale(let state): return MatchedFolder(vault: vault, grant: grant, stale: state)
                }
            }
        }
    }

    private func registeredFolder(_ source: URL, in catalog: VaultCatalog) throws -> Vault? {
        let library = try catalog.library(home: config.home)
        let matches = try matchingFolders(for: source, in: library)
        try Task.checkCancellation()
        guard let match = matches.first else { return nil }
        // Older versions allowed independent drafts of the same provider.
        // Leave the active draft in place or require explicit selection.
        let current = library.active.flatMap { active in matches.first { $0.vault == active } }
        guard matches.count == 1 || current != nil else { throw FolderOpenFailure(stage: .prepare) }
        let selected = current ?? match
        try FolderOpenFailure.during(.prepare) { try requireWorkspaceMutationRoot(selected.vault.root) }
        if let stale = selected.stale {
            try? selected.grant.renew(stale, with: source)
        }
        return selected.vault
    }

    private func load() throws -> VaultCatalog {
        let original = try config.read()
        var catalog = original ?? VaultCatalog()
        if catalog.localVaults != nil { return catalog }
        let legacy = try workspaceFileURL(root: config.home, path: "Documents/Tolaria Vault")
        if legacyLabel != nil || FileManager.default.fileExists(atPath: legacy.path) {
            catalog.localVaults = [try importLegacy(at: legacy)]
            if catalog.activeId == nil { catalog.activeLocalId = "local-legacy" }
        } else if original == nil {
            catalog.appendLocal(try VaultStarter(config: config, source: starter).prepare())
        } else {
            catalog.localVaults = []
        }
        try config.publish(catalog)
        return catalog
    }

    private func importLegacy(at root: URL) throws -> VaultRecord {
        let trimmed = legacyLabel?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let label = trimmed.isEmpty ? "Tolaria Vault" : trimmed
        let record = VaultRecord(id: "local-legacy", label: label, directory: "Tolaria Vault")
        try validateRoot(record.resolve(home: config.home, git: false))
        _ = try WorkspaceFileIndex(root: root).read()
        return record
    }

    private func validateRoot(_ vault: Vault) throws {
        try requireWorkspaceMutationRoot(vault.root)
        if vault.repositoryURL != nil {
            let metadata = vault.root.appendingPathComponent(".git")
            let values = try metadata.resourceValues(forKeys: [.isDirectoryKey, .isSymbolicLinkKey])
            guard values.isDirectory == true, values.isSymbolicLink != true else {
                throw WorkspaceFileError.invalidPath
            }
        }
        let store = try managedWorkspaceText(vault.root.absoluteString, home: config.home)
        let linked = try LinkedWorkspaceStore(home: config.home).session(vault.root.absoluteString).isLinked
        let external = linked || vault.repositoryURL != nil
        let ledger = external ? SyncReplayLedger(vault: vault, home: config.home) : nil
        try replay.capture(store, ledger: ledger) { try store.recover() }
    }
}

extension VaultStore {
    func prepareReconnect(_ vault: Vault) throws -> FolderReconnect {
        try workspaceMutationLock.withLock { try FolderReconnect(vault: vault, config: config) }
    }

    func reconnectFolder(_ target: FolderReconnect, choosing selected: URL) throws {
        try target.apply(selected, config: config)
    }
}
