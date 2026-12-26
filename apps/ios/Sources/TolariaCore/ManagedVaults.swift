import Foundation

struct CloneResult: Sendable {
    let library: VaultLibrary
    let recovered: Bool
}

actor ManagedVaults {
    private let config: VaultCatalogFile

    init(home: URL) {
        config = VaultCatalogFile(home: home)
    }

    // The catalog lock never spans the network. A concurrent local vault change
    // must survive publication. A completed checkout remains intact on I/O error.
    func clone(_ remote: String, _ checkout: (URL, URL) async throws -> Void) async throws -> CloneResult {
        let url = try GitHubRepository.normalizedURL(remote)
        let registration = CloneRegistration(home: config.home, remote: url)
        if let pending = try workspaceMutationLock.withLock({ try registration.recall() }) {
            return try CloneResult(library: register(pending, receipt: registration), recovered: true)
        }
        let record = VaultRecord(id: "vault-" + UUID().uuidString.lowercased(),
                                 label: url.deletingPathExtension().lastPathComponent,
                                 repositoryUrl: url.absoluteString)
        let vault = try record.resolve(home: config.home, git: true)
        let parent = vault.root.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: parent, withIntermediateDirectories: true)
        try requireWorkspaceMutationRoot(parent)
        try Task.checkCancellation()
        try await checkout(url, vault.root)
        try workspaceMutationLock.withLock { try registration.record(record) }
        return try CloneResult(library: register(record, receipt: registration), recovered: false)
    }

    private func register(_ record: VaultRecord, receipt: CloneRegistration) throws -> VaultLibrary {
        try workspaceMutationLock.withLock {
            try Task.checkCancellation()
            guard try receipt.recall()?.id == record.id else { throw WorkspaceFileError.externalChange }
            let vault = try record.resolve(home: config.home, git: true)
            let result = try mutate { catalog in
                if !catalog.vaults.contains(where: { $0.id == vault.id }) { catalog.vaults.append(record) }
                catalog.activate(vault)
            }
            try receipt.clear(for: record.id)
            return result
        }
    }

    func alias(_ value: String, for vault: Vault) throws -> VaultLibrary {
        let slug = Self.slug(value)
        let reset = value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        guard reset || !slug.isEmpty else { throw WorkspaceFileError.invalidPath }
        let desired = reset ? Self.slug(vault.label) : slug
        return try mutate { catalog in
            try validateAlias(desired, for: vault, in: catalog)
            let update: (VaultRecord) -> VaultRecord = { record in
                var changed = record
                if record.id == vault.id { changed.alias = reset ? nil : slug }
                return changed
            }
            catalog.localVaults = catalog.localVaults?.map(update)
            catalog.vaults = catalog.vaults.map(update)
        }
    }

    private func validateAlias(_ desired: String, for vault: Vault, in catalog: VaultCatalog) throws {
        let existing = try catalog.library(home: config.home).vaults
        guard existing.contains(where: { $0.id == vault.id }) else { throw CocoaError(.fileNoSuchFile) }
        guard !existing.contains(where: { $0.id != vault.id && Self.slug($0.alias ?? $0.label) == desired })
        else { throw WorkspaceFileError.externalChange }
    }

    func forget(_ vault: Vault) throws -> VaultLibrary {
        try mutate { catalog in
            if let remote = vault.repositoryURL {
                try CloneRegistration(home: config.home, remote: remote).clear(for: vault.id)
            }
            catalog.localVaults?.removeAll { $0.id == vault.id }
            catalog.vaults.removeAll { $0.id == vault.id }
            if catalog.activeLocalId == vault.id { catalog.activeLocalId = nil }
            if catalog.activeId == vault.id { catalog.activeId = nil }
        }
    }

    func reviewLocalCopy(_ vault: Vault) throws -> LocalCopyApproval {
        try workspaceMutationLock.withLock {
            let catalog = try currentCatalog()
            return try LocalCopyApproval(vault, in: catalog, home: config.home)
        }
    }

    /// The catalog backup can restore access, but cannot authorize erasure.
    private func currentCatalog() throws -> VaultCatalog {
        _ = try config.read()
        let bytes = try Data(contentsOf: config.location("git-vaults.json"))
        return try JSONDecoder().decode(VaultCatalog.self, from: bytes)
    }

    func removeLocalCopy(_ approval: LocalCopyApproval) throws -> VaultLibrary {
        try workspaceMutationLock.withLock {
            try Task.checkCancellation()
            var catalog = try currentCatalog()
            let vault = approval.vault
            guard try LocalCopyApproval(vault, in: catalog, home: config.home) == approval else {
                throw WorkspaceFileError.externalChange
            }
            catalog.localVaults?.removeAll { $0.id == vault.id }
            if catalog.activeLocalId == vault.id { catalog.activeLocalId = nil }
            let updated = try catalog.library(home: config.home)
            try CheckoutCleanup(config: config).remove(vault, publishing: catalog, approval: approval)
            return updated
        }
    }

    /// Only a catalog-owned checkout is disposable. Local vaults and provider sources
    /// never go through this path. If publication fails the checkout is left intact.
    func removeCopy(_ vault: Vault) throws -> VaultLibrary {
        try workspaceMutationLock.withLock {
            guard var catalog = try config.read(),
                  let record = catalog.vaults.first(where: { $0.id == vault.id }),
                  try record.resolve(home: config.home, git: true) == vault else {
                throw WorkspaceFileError.invalidPath
            }
            catalog.vaults.removeAll { $0.id == vault.id }
            if catalog.activeId == vault.id { catalog.activeId = nil }
            let updated = try catalog.library(home: config.home)
            if let remote = vault.repositoryURL {
                try CloneRegistration(home: config.home, remote: remote).clear(for: vault.id)
            }
            try CheckoutCleanup(config: config).remove(vault, publishing: catalog)
            return updated
        }
    }

    static func slug(_ value: String) -> String {
        value.lowercased().split { !$0.isASCII || (!$0.isNumber && !$0.isLetter) }.joined(separator: "-")
    }

    private func mutate(_ edit: (inout VaultCatalog) throws -> Void) throws -> VaultLibrary {
        try workspaceMutationLock.withLock {
            guard var catalog = try config.read() else { throw CocoaError(.fileReadNoSuchFile) }
            try edit(&catalog)
            let library = try catalog.library(home: config.home)
            try config.publish(catalog)
            return library
        }
    }
}
