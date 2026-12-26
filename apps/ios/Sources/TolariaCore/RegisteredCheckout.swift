import Foundation

/// A missing checkout may be re-downloaded. A damaged or inaccessible one
/// could still contain unpublished work and must stay available for recovery.
enum RegisteredCheckout {
    static func find(_ remote: URL, in vaults: [Vault], active: Vault? = nil) throws -> Vault? {
        let expected = try identity(remote)
        let matches = try vaults.filter { vault in
            guard let url = vault.repositoryURL else { return false }
            return try identity(url) == expected
        }
        let ordered = matches.sorted { rank($0, active, remote) < rank($1, active, remote) }
        return try ordered.first { try present($0.root) }
    }

    private static func rank(_ vault: Vault, _ active: Vault?, _ remote: URL) -> Int {
        if vault.id == active?.id { return 0 }
        return vault.repositoryURL == remote ? 1 : 2
    }

    private static func identity(_ remote: URL) throws -> URL {
        try GitHubRepository.normalizedURL(remote.absoluteString.lowercased())
    }

    private static func present(_ root: URL) throws -> Bool {
        do {
            try requireDirectory(root)
        } catch CocoaError.fileReadNoSuchFile {
            return false
        }
        try requireDirectory(root.appendingPathComponent(".git", isDirectory: true))
        return true
    }

    private static func requireDirectory(_ directory: URL) throws {
        let attributes = try FileManager.default.attributesOfItem(atPath: directory.path)
        guard attributes[.type] as? FileAttributeType == .typeDirectory else {
            throw WorkspaceFileError.invalidPath
        }
    }
}
