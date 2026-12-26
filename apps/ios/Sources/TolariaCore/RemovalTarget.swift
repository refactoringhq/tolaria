import Foundation

/// Older receipts contain only the Git ID. A local listing can have an ID
/// unrelated to its copy's folder, so retain both until cleanup completes.
struct RemovalTarget {
    let id: String
    private let localName: String?

    private var relative: String {
        if let localName { return "Local Vaults/" + localName }
        return "Git Vaults/" + id
    }

    var receipt: Data {
        guard let localName else { return Data(id.utf8) }
        return Data("local\n\(id)\n\(localName)".utf8)
    }

    init(_ vault: Vault) {
        id = vault.id
        localName = vault.repositoryURL == nil ? vault.root.lastPathComponent : nil
    }

    init(id: String, data: Data) throws {
        self.id = id
        if data == Data(id.utf8) {
            localName = nil
            return
        }
        guard let decoded = String(data: data, encoding: .utf8) else { throw WorkspaceFileError.invalidPath }
        let fields = decoded.components(separatedBy: "\n")
        guard fields.count == 3, LocalCopyApproval.isCopy(fields[2]) else { throw WorkspaceFileError.invalidPath }
        localName = fields[2]
        guard receipt == data else { throw WorkspaceFileError.invalidPath }
    }

    init(id: String, staged: URL) throws {
        let marker = try Self.marker(staged)
        guard FileManager.default.fileExists(atPath: marker.path) else {
            try self.init(id: id, data: Data(id.utf8))
            return
        }
        let saved = try JSONDecoder().decode(Marker.self, from: Data(contentsOf: marker))
        try self.init(id: id, data: saved.receipt)
        guard localName != nil else { throw WorkspaceFileError.invalidPath }
    }

    static func marker(_ folder: URL) throws -> URL {
        try workspaceFileURL(root: folder, path: "local.txt")
    }

    private struct Marker: Codable {
        let receipt: Data
        let volume: UInt64
        let inode: UInt64
        let contents: WorkspaceEntryFingerprint
    }

    func mark(_ folder: URL, identity: LocalEntryIdentity?) throws {
        guard localName != nil else { return }
        guard let identity else { throw WorkspaceFileError.invalidPath }
        let saved = Marker(receipt: receipt, volume: identity.volume, inode: identity.inode,
                           contents: identity.contents)
        try JSONEncoder().encode(saved).write(to: Self.marker(folder), options: .atomic)
    }

    /// The app can die after restoring the directory but before restoring
    /// its sync grant. Recheck the live copy even when the stage lacks it.
    static func requireOriginal(_ root: URL, staged: URL) throws {
        let data = try Data(contentsOf: marker(staged))
        let saved = try JSONDecoder().decode(Marker.self, from: data)
        let current = try LocalEntryIdentity(root)
        guard saved.volume == current.volume, saved.inode == current.inode,
              saved.contents == current.contents else { throw WorkspaceFileError.externalChange }
    }

    /// No payload was moved yet, or a previous restore or erase has finished.
    /// Even a truncated marker is safe to retire when it is the only file.
    static func discardEmptyStage(_ folder: URL) throws -> Bool {
        let manager = FileManager.default
        let names = try manager.contentsOfDirectory(atPath: folder.path)
        if names == ["local.txt"] {
            let marker = try marker(folder)
            guard try marker.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true else {
                throw WorkspaceFileError.invalidPath
            }
            try manager.removeItem(at: marker)
        } else if !names.isEmpty {
            return false
        }
        try manager.removeItem(at: folder)
        return true
    }

    func root(home: URL) throws -> URL {
        try workspaceFileURL(root: home, path: "Documents/" + relative)
    }

    func original(in catalog: VaultCatalog, home: URL) throws -> Vault? {
        let library = try catalog.library(home: home)
        let location = try root(home: home)
        let matches = library.vaults.filter { $0.id == id || $0.root.path == location.path }
        guard let vault = matches.first else { return nil }
        guard matches.count == 1, vault.id == id, vault.root.path == location.path else {
            throw WorkspaceFileError.externalChange
        }
        return vault
    }
}
