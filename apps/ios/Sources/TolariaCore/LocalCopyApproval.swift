import Foundation

/// Only a managed app copy can be deleted. A Files URL, legacy import,
/// starter vault or second listing for the same folder is never eligible.
struct LocalCopyApproval: Equatable, Sendable {
    let vault: Vault
    let folder: LocalEntryIdentity
    private let grant: LocalEntryIdentity?

    var linked: Bool { grant != nil }

    static func eligible(_ vault: Vault) -> Bool {
        vault.repositoryURL == nil && isCopy(vault.root.lastPathComponent)
    }

    static func isCopy(_ name: String) -> Bool {
        guard name.hasPrefix("local-"), let id = UUID(uuidString: String(name.dropFirst(6))) else { return false }
        return name == "local-" + id.uuidString.lowercased()
    }

    init(_ vault: Vault, in catalog: VaultCatalog, home: URL) throws {
        let library = try catalog.library(home: home)
        let matches = library.vaults.filter { $0.root.path == vault.root.path }
        guard Self.eligible(vault), matches == [vault] else { throw WorkspaceFileError.invalidPath }
        try requireWorkspaceMutationRoot(vault.root)
        self.vault = vault
        folder = try LocalEntryIdentity(vault.root)
        let bookmark = try LocalBookmark(home: home, vault: vault)
        try bookmark.requireIndependent(vault.root)
        try bookmark.requireSettled()
        grant = try bookmark.identity()
    }

    /// Check the moved objects too. A change before the exclusive rename must
    /// return the directory to its owner instead of committing a stale review.
    func verifyStaged(in directory: URL) throws {
        let copy = try workspaceFileURL(root: directory, path: "checkout")
        let state = try workspaceFileURL(root: directory, path: "bookmark")
        guard try LocalEntryIdentity(copy) == folder,
              try LocalBookmark.identity(at: state) == grant else { throw WorkspaceFileError.externalChange }
    }
}

struct LocalBookmark {
    private let directory: URL
    let file: URL

    init(home: URL, vault: Vault) throws {
        let session = try LinkedWorkspaceStore(home: home).session(vault.root.absoluteString)
        directory = try workspaceFileURL(root: home, path: "Library/Application Support/TolariaLinkedFolders")
        file = try workspaceFileURL(root: directory, path: session.stateFile.lastPathComponent)
        guard file.path == session.stateFile.path else { throw WorkspaceFileError.invalidPath }
    }

    /// Match only folders that still have a resolvable grant. Never replace
    /// a grant or its sync baseline on the strength of the folder's label.
    func refers(to folder: URL) throws -> Bool {
        guard try Self.regularFile(at: file) else { return false }
        let (source, stale) = try Self.source(of: file)
        guard source.standardizedFileURL.path.utf8.elementsEqual(folder.standardizedFileURL.path.utf8)
        else { return false }
        guard !stale else { throw LinkedWorkspaceError.invalidState }
        let scoped = source.startAccessingSecurityScopedResource()
        defer { if scoped { source.stopAccessingSecurityScopedResource() } }
        try requireWorkspaceMutationRoot(folder)
        let keys: Set<URLResourceKey> = [.fileResourceIdentifierKey]
        guard let saved = try source.resourceValues(forKeys: keys).fileResourceIdentifier,
              let selected = try folder.resourceValues(forKeys: keys).fileResourceIdentifier,
              saved.isEqual(selected) else { throw WorkspaceFileError.externalChange }
        return true
    }

    /// Listing-only removal preserves the grant. Include those links as well
    /// as current vaults when checking which provider paths are in use.
    func requireIndependent(_ root: URL) throws {
        let manager = FileManager.default
        guard manager.fileExists(atPath: directory.path) else { return }
        let copy = root.resolvingSymlinksInPath().pathComponents.map { $0.lowercased() }
        for name in try manager.contentsOfDirectory(atPath: directory.path) {
            guard name.range(of: #"^[0-9a-f]{64}\.json\z"#, options: .regularExpression) != nil else { continue }
            let grant = try workspaceFileURL(root: directory, path: name)
            let (source, _) = try Self.source(of: grant)
            let provider = source.resolvingSymlinksInPath().pathComponents.map { $0.lowercased() }
            guard !copy.starts(with: provider), !provider.starts(with: copy) else {
                throw WorkspaceFileError.externalChange
            }
        }
    }

    private static func source(of file: URL) throws -> (URL, stale: Bool) {
        guard try regularFile(at: file) else { throw LinkedWorkspaceError.invalidState }
        let state = try JSONDecoder().decode(LinkedWorkspaceState.self, from: Data(contentsOf: file))
        guard state.version == 1 else { throw LinkedWorkspaceError.invalidState }
        var stale = false
        let url = try URL(resolvingBookmarkData: state.bookmark, options: .withoutUI, bookmarkDataIsStale: &stale)
        guard url.isFileURL else { throw LinkedWorkspaceError.invalidState }
        return (url, stale)
    }

    func requireSettled() throws {
        let journal = try workspaceFileURL(root: directory, path: file.lastPathComponent + ".resolution.json")
        guard !FileManager.default.fileExists(atPath: journal.path) else { throw WorkspaceFileError.externalChange }
    }

    func identity() throws -> LocalEntryIdentity? { try Self.identity(at: file) }

    static func identity(at file: URL) throws -> LocalEntryIdentity? {
        guard try regularFile(at: file) else { return nil }
        return try LocalEntryIdentity(file)
    }

    private static func regularFile(at file: URL) throws -> Bool {
        guard FileManager.default.fileExists(atPath: file.path) else { return false }
        guard try file.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true else {
            throw WorkspaceFileError.invalidPath
        }
        return true
    }
}
