import Foundation

private struct StarterMarker: Codable, Equatable {
    let version: Int
    let label: String
    let revision: String

    func validate() throws {
        guard version == 1, !label.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              revision.range(of: #"^[a-f0-9]{40}\z"#, options: .regularExpression) != nil else {
            throw CocoaError(.fileReadCorruptFile)
        }
    }

    var entry: VaultRecord {
        VaultRecord(id: "getting-started", label: label, directory: "Local Vaults/getting-started")
    }
}

private struct StarterManifest: Decodable {
    let revision: String
    let label: String
    let files: [StarterAsset]

    var marker: StarterMarker { StarterMarker(version: 1, label: label, revision: revision) }

    func populate(_ staging: URL, from source: URL) throws {
        let paths = Set(files.map { $0.path.lowercased() })
        guard !files.isEmpty, paths.count == files.count else { throw CocoaError(.fileReadCorruptFile) }
        try validateTextBatchPaths(Array(paths))
        try FileManager.default.createDirectory(at: staging, withIntermediateDirectories: true)
        for file in files { try file.install(in: staging, from: source) }
    }
}

private struct StarterAsset: Decodable {
    let path: String
    let sha256: String
    let text: String?
    let asset: String?

    func install(in staging: URL, from source: URL) throws {
        guard path.rangeOfCharacter(from: .controlCharacters) == nil else { throw WorkspaceFileError.invalidPath }
        let target = try workspaceFileURL(root: staging, path: path)
        let bytes = try contents(from: source)
        guard textRecoveryDigest(bytes) == sha256 else { throw CocoaError(.fileReadCorruptFile) }
        if !FileManager.default.fileExists(atPath: target.path) {
            let parent = target.deletingLastPathComponent()
            try FileManager.default.createDirectory(at: parent, withIntermediateDirectories: true)
            try bytes.write(to: target, options: .atomic)
        }
        guard try Data(contentsOf: target) == bytes else { throw CocoaError(.fileReadCorruptFile) }
    }

    private func contents(from source: URL) throws -> Data {
        switch (text, asset) {
        case (let text?, nil):
            return Data(text.utf8)
        case (nil, let asset?) where asset.hasPrefix("images/"):
            return try Data(contentsOf: workspaceFileURL(root: source, path: asset))
        default:
            throw CocoaError(.fileReadCorruptFile)
        }
    }
}

struct VaultStarter {
    let config: VaultCatalogFile
    let source: URL

    func prepare() throws -> VaultRecord {
        let destination = try workspaceFileURL(root: config.home, path: "Documents/Local Vaults/getting-started")
        let staging = try config.location("starter-vault-staging")
        let marker = try config.location("starter-vault.json")
        let saved = try recoverMarker(marker, staging: staging)
        try checkPriorVaults(destination, resuming: saved != nil)
        if let saved, exists(destination) {
            guard !exists(staging) else { throw WorkspaceFileError.externalChange }
            try requireWorkspaceMutationRoot(destination)
            return saved.entry
        }
        let file = try workspaceFileURL(root: source, path: "manifest.json")
        let plan = try JSONDecoder().decode(StarterManifest.self, from: Data(contentsOf: file))
        try plan.marker.validate()
        if let saved, saved != plan.marker { throw WorkspaceFileError.externalChange }
        try save(plan.marker, to: marker)
        try plan.populate(staging, from: source)
        let parent = destination.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: parent, withIntermediateDirectories: true)
        try relocateWorkspaceEntry(staging, destination)
        return plan.marker.entry
    }

    private func recoverMarker(_ file: URL, staging: URL) throws -> StarterMarker? {
        let pending = try config.location("starter-vault.json.pending")
        if exists(file) { return try readMarker(file) }
        guard !exists(staging) else { throw WorkspaceFileError.externalChange }
        guard exists(pending) else { return nil }
        guard try !hasPriorDirectories() else { throw WorkspaceFileError.externalChange }
        let record = try readMarker(pending)
        try relocateWorkspaceEntry(pending, file)
        return record
    }

    private func readMarker(_ file: URL) throws -> StarterMarker {
        let record = try JSONDecoder().decode(StarterMarker.self, from: Data(contentsOf: file))
        try record.validate()
        return record
    }

    private func save(_ marker: StarterMarker, to file: URL) throws {
        if exists(file) { return }
        let pending = try config.location("starter-vault.json.pending")
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(marker).write(to: pending, options: .atomic)
        guard try readMarker(pending) == marker else { throw CocoaError(.fileReadCorruptFile) }
        try relocateWorkspaceEntry(pending, file)
    }

    private func checkPriorVaults(_ destination: URL, resuming: Bool) throws {
        guard try hasPriorDirectories() else { return }
        let git = try workspaceFileURL(root: config.home, path: "Documents/Git Vaults")
        guard resuming, !exists(git) else { throw WorkspaceFileError.externalChange }
        let local = destination.deletingLastPathComponent()
        let children = try FileManager.default.contentsOfDirectory(atPath: local.path)
        guard children.allSatisfy({ $0 == destination.lastPathComponent }) else {
            throw WorkspaceFileError.externalChange
        }
    }

    private func hasPriorDirectories() throws -> Bool {
        try ["Local Vaults", "Git Vaults", "Tolaria Vault"].contains { name in
            try exists(workspaceFileURL(root: config.home, path: "Documents/" + name))
        }
    }

    private func exists(_ file: URL) -> Bool {
        FileManager.default.fileExists(atPath: file.path)
    }
}
