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
        return try addLocal(label: label) { destination in
            try FileManager.default.createDirectory(at: destination, withIntermediateDirectories: false)
        }
    }

    func linkFolder(url: URL) throws -> VaultLibrary {
        guard url.isFileURL, !url.lastPathComponent.isEmpty else { throw FolderOpenFailure(stage: .picker) }
        let links = LinkedWorkspaceStore(home: config.home)
        return try FolderOpenFailure.during(.catalog) {
            try addLocal(label: url.lastPathComponent) { destination in
                try FolderOpenFailure.during(.importFolder) {
                    _ = try links.connect(source: url, cache: destination)
                }
            }
        }
    }

    private func addLocal(label: String, prepare: (URL) throws -> Void) throws -> VaultLibrary {
        try workspaceMutationLock.withLock {
            var catalog = try load()
            let identifier = "local-" + UUID().uuidString.lowercased()
            let entry = VaultRecord(id: identifier, label: label, directory: "Local Vaults/" + identifier)
            let destination = try entry.resolve(home: config.home, git: false).root
            let parent = destination.deletingLastPathComponent()
            try FileManager.default.createDirectory(at: parent, withIntermediateDirectories: true)
            try prepare(destination)
            catalog.appendLocal(entry)
            try config.publish(catalog)
            return try catalog.library(home: config.home)
        }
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
