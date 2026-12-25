import Foundation

actor VaultStore {
    private let config: VaultCatalogFile
    private let starter: URL

    init(home: URL, starter: URL) {
        config = VaultCatalogFile(home: home)
        self.starter = starter
    }

    func start() throws -> VaultLibrary {
        try workspaceMutationLock.withLock {
            let library = try load().library(home: config.home)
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
        guard url.isFileURL, !url.lastPathComponent.isEmpty else { throw WorkspaceFileError.invalidPath }
        let links = LinkedWorkspaceStore(home: config.home)
        return try addLocal(label: url.lastPathComponent) { destination in
            _ = try links.connect(source: url, cache: destination)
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
        if FileManager.default.fileExists(atPath: legacy.path) {
            try requireWorkspaceMutationRoot(legacy)
            catalog.localVaults = [VaultRecord(id: "local-legacy", label: "Tolaria Vault", directory: "Tolaria Vault")]
            if catalog.activeId == nil { catalog.activeLocalId = "local-legacy" }
        } else if original == nil {
            catalog.appendLocal(try VaultStarter(config: config, source: starter).prepare())
        } else {
            catalog.localVaults = []
        }
        try config.publish(catalog)
        return catalog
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
        try managedWorkspaceText(vault.root.absoluteString, home: config.home).recover()
    }
}
