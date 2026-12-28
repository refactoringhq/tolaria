import Foundation

struct Vault: Identifiable, Hashable, Sendable {
    let id: String
    let label: String
    let alias: String?
    let root: URL
    let repositoryURL: URL?
}

struct VaultLibrary: Sendable {
    let vaults: [Vault]
    let active: Vault?
}

struct VaultRecord: Codable {
    let id: String
    let label: String
    var alias: String?
    var directory: String?
    var repositoryUrl: String?

    func resolve(home: URL, git: Bool) throws -> Vault {
        try validate()
        let relative = try relativeDirectory(git: git)
        let root = try workspaceFileURL(root: home, path: "Documents/" + relative)
        let repository = try repositoryUrl.map(validatedGitHubURL)
        return Vault(id: id, label: label, alias: alias, root: root, repositoryURL: repository)
    }

    private func validate() throws {
        guard id.range(of: #"^[a-z0-9-]{1,80}\z"#, options: .regularExpression) != nil,
              !label.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            throw CocoaError(.fileReadCorruptFile)
        }
        if let alias, alias.range(of: #"^[a-z0-9]+(?:-[a-z0-9]+)*\z"#, options: .regularExpression) == nil {
            throw CocoaError(.fileReadCorruptFile)
        }
    }

    private func relativeDirectory(git: Bool) throws -> String {
        if git {
            guard repositoryUrl != nil, directory == nil else { throw CocoaError(.fileReadCorruptFile) }
            return "Git Vaults/" + id
        }
        guard let directory, repositoryUrl == nil else { throw CocoaError(.fileReadCorruptFile) }
        let pattern = #"^(?:Tolaria Vault|Local Vaults/[a-z0-9-]{1,80})\z"#
        guard directory.range(of: pattern, options: .regularExpression) != nil else {
            throw WorkspaceFileError.invalidPath
        }
        return directory
    }

    private func validatedGitHubURL(_ value: String) throws -> URL {
        let pattern = #"^https://github\.com/[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+/?\z"#
        guard value.range(of: pattern, options: .regularExpression) != nil,
              let url = URL(string: value),
              url.pathComponents.dropFirst().allSatisfy({ ![".", "..", ".git"].contains($0) }) else {
            throw CocoaError(.fileReadCorruptFile)
        }
        return url
    }
}

struct VaultCatalog: Codable {
    var vaults: [VaultRecord] = []
    var activeId: String?
    var localVaults: [VaultRecord]?
    var activeLocalId: String?

    func library(home: URL) throws -> VaultLibrary {
        let local = try (localVaults ?? []).map { try $0.resolve(home: home, git: false) }
        let git = try vaults.map { try $0.resolve(home: home, git: true) }
        let all = local + git
        let activeLocal = local.first { $0.id == activeLocalId }
        let activeGit = git.first { $0.id == activeId }
        guard Set(all.map(\.id)).count == all.count, activeGit == nil || activeLocal == nil else {
            throw CocoaError(.fileReadCorruptFile)
        }
        return VaultLibrary(vaults: all, active: activeLocal ?? activeGit)
    }

    mutating func activate(_ selected: Vault) {
        activeLocalId = selected.repositoryURL == nil ? selected.id : nil
        activeId = selected.repositoryURL == nil ? nil : selected.id
    }

    mutating func appendLocal(_ record: VaultRecord) {
        localVaults = (localVaults ?? []) + [record]
        activeLocalId = record.id
        activeId = nil
    }
}

extension VaultCatalog {
    init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        vaults = try values.decode([VaultRecord].self, forKey: .vaults)
        activeId = try Self.selection(.activeId, in: vaults, from: values)
        // Only a missing list predates multiple vaults. Null must use catalog recovery.
        if values.contains(.localVaults) {
            let entries = try values.decode([VaultRecord].self, forKey: .localVaults)
            localVaults = entries
            activeLocalId = try Self.selection(.activeLocalId, in: entries, from: values)
        }
    }

    // React Native only selects matching string IDs. A stale preference must not
    // cause recovery to replace the current vault list with an older backup.
    private static func selection(
        _ key: CodingKeys, in entries: [VaultRecord], from values: KeyedDecodingContainer<CodingKeys>
    ) throws -> String? {
        do {
            let selected = try values.decodeIfPresent(String.self, forKey: key)
            return entries.first { $0.id == selected }?.id
        } catch DecodingError.typeMismatch {
            return nil
        }
    }
}

struct VaultCatalogFile {
    let home: URL

    func location(_ name: String) throws -> URL {
        try workspaceFileURL(root: home, path: "Documents/.tolaria-mobile-config/" + name)
    }

    func read() throws -> VaultCatalog? {
        try workspaceMutationLock.withLock {
            let catalog = try readCatalog()
            try CheckoutCleanup(config: self).resume(catalog)
            return catalog
        }
    }

    private func readCatalog() throws -> VaultCatalog? {
        let primary = try location("git-vaults.json")
        let backup = try location("git-vaults.json.backup")
        do {
            if let data = try optionalData(primary) { return try decode(data) }
        } catch {
            guard let saved = try optionalData(backup) else { throw error }
            return try decode(saved)
        }
        if let saved = try optionalData(backup) { return try decode(saved) }
        return try optionalData(location("git-vaults.json.pending")).map(decode)
    }

    func publish(_ catalog: VaultCatalog) throws {
        let primary = try location("git-vaults.json")
        let backup = try location("git-vaults.json.backup")
        let pending = try location("git-vaults.json.pending")
        let encoded = try JSONEncoder().encode(catalog)
        _ = try decode(encoded)
        let parent = primary.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: parent, withIntermediateDirectories: true)
        if let current = try optionalData(primary) {
            try preserve(current, at: backup)
        }
        try encoded.write(to: pending, options: .atomic)
        let checked = try Data(contentsOf: pending)
        guard checked == encoded else { throw WorkspaceFileError.externalChange }
        try checked.write(to: primary, options: .atomic)
        try FileManager.default.removeItem(at: pending)
    }

    private func preserve(_ current: Data, at backup: URL) throws {
        do {
            _ = try decode(current)
        } catch {
            _ = try decode(Data(contentsOf: backup))
            return
        }
        try current.write(to: backup, options: .atomic)
    }

    private func optionalData(_ url: URL) throws -> Data? {
        do {
            return try Data(contentsOf: url)
        } catch CocoaError.fileReadNoSuchFile {
            return nil
        }
    }

    private func decode(_ data: Data) throws -> VaultCatalog {
        let catalog = try JSONDecoder().decode(VaultCatalog.self, from: data)
        _ = try catalog.library(home: home)
        return catalog
    }
}
