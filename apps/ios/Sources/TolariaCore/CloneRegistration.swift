import Foundation

/// Remember only a completed download that still needs a catalog entry.
/// Reopening the exact same remote can finish registration without a network call.
struct CloneRegistration {
    let home: URL
    let remote: URL

    private struct Receipt: Codable {
        let record: VaultRecord
        let identity: UInt64
        let configuration: WorkspaceEntryFingerprint?

        init(_ record: VaultRecord, home: URL) throws {
            let vault = try record.resolve(home: home, git: true)
            try requireWorkspaceMutationRoot(vault.root)
            let metadata = vault.root.appendingPathComponent(".git", isDirectory: true)
            try requireWorkspaceMutationRoot(metadata)
            let attributes = try FileManager.default.attributesOfItem(atPath: metadata.path)
            guard let inode = attributes[.systemFileNumber] as? NSNumber else { throw WorkspaceFileError.invalidPath }
            self.record = record
            identity = inode.uint64Value
            configuration = try workspaceEntryFingerprint(metadata.appendingPathComponent("config"))
            if configuration?.directory == true { throw WorkspaceFileError.invalidPath }
        }
    }

    private func location() throws -> URL {
        let name = textRecoveryDigest(Data(remote.absoluteString.utf8))
        return try workspaceFileURL(root: home, path: "Library/Application Support/TolariaDownloads/" + name)
    }

    private func receipt() throws -> Receipt? {
        let file = try location()
        guard FileManager.default.fileExists(atPath: file.path) else { return nil }
        let receipt = try JSONDecoder().decode(Receipt.self, from: Data(contentsOf: file))
        guard receipt.record.repositoryUrl == remote.absoluteString else { throw WorkspaceFileError.externalChange }
        return receipt
    }

    func recall() throws -> VaultRecord? {
        guard let saved = try receipt() else { return nil }
        let vault = try saved.record.resolve(home: home, git: true)
        do {
            _ = try FileManager.default.attributesOfItem(atPath: vault.root.path)
        } catch CocoaError.fileReadNoSuchFile {
            try clear(for: vault.id)
            return nil
        }
        let current = try Receipt(saved.record, home: home)
        guard saved.identity == current.identity, saved.configuration == current.configuration else {
            throw WorkspaceFileError.externalChange
        }
        return saved.record
    }

    func record(_ completed: VaultRecord) throws {
        let value = try Receipt(completed, home: home)
        let file = try location()
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        guard !FileManager.default.fileExists(atPath: file.path) else { throw WorkspaceFileError.externalChange }
        try JSONEncoder().encode(value).write(to: file, options: .atomic)
    }

    func clear(for id: String) throws {
        guard try receipt()?.record.id == id else { return }
        try FileManager.default.removeItem(at: location())
    }
}
