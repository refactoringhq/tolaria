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

    enum FolderMatch {
        case none
        case current
        case stale(LinkedWorkspaceState)
    }

    /// Match only folders that still have a resolvable grant. Never replace
    /// a grant or its sync baseline on the strength of the folder's label.
    func match(_ folder: URL) throws -> FolderMatch {
        guard try Self.regularFile(at: file) else { return .none }
        let state = try Self.state(of: file)
        let folderScoped = folder.startAccessingSecurityScopedResource()
        defer { if folderScoped { folder.stopAccessingSecurityScopedResource() } }
        try requireWorkspaceMutationRoot(folder)
        if let expected = state.identity, try LinkedFolderIdentity(folder) != expected { return .none }
        guard let (source, stale) = try Self.resolvedSource(of: state, allowMissing: true),
              try Self.sameResource(source, folder) else { return .none }
        guard stale else { return .current }
        // A stale bookmark at the same path can come from path fallback onto a
        // deleted-and-recreated directory. Only allow stale renewal on a real rename.
        guard state.identity != nil || Self.isRenamedBookmark(state.bookmark, resolved: source) else {
            throw LinkedWorkspaceError.invalidState
        }
        return .stale(state)
    }

    private static func sameResource(_ source: URL, _ folder: URL) throws -> Bool {
        let sourceScoped = source.startAccessingSecurityScopedResource()
        defer { if sourceScoped { source.stopAccessingSecurityScopedResource() } }
        let keys: Set<URLResourceKey> = [.fileResourceIdentifierKey]
        guard let saved = try source.resourceValues(forKeys: keys).fileResourceIdentifier,
              let selected = try folder.resourceValues(forKeys: keys).fileResourceIdentifier else { return false }
        return saved.isEqual(selected)
    }

    /// Listing-only removal preserves the grant. Include those links as well
    /// as current vaults when checking which provider paths are in use.
    func requireIndependent(_ root: URL) throws {
        let manager = FileManager.default
        guard manager.fileExists(atPath: directory.path) else { return }
        let copy = Self.normalizedComponents(of: root)
        for name in try manager.contentsOfDirectory(atPath: directory.path) {
            guard name.range(of: #"^[0-9a-f]{64}\.json\z"#, options: .regularExpression) != nil else { continue }
            let grant = try workspaceFileURL(root: directory, path: name)
            let state = try Self.state(of: grant)
            guard let provider = try Self.providerComponents(of: state) else { continue }
            guard !copy.starts(with: provider), !provider.starts(with: copy) else {
                throw WorkspaceFileError.externalChange
            }
        }
    }

    func renew(_ state: LinkedWorkspaceState, with folder: URL) throws {
        let scoped = folder.startAccessingSecurityScopedResource()
        defer { if scoped { folder.stopAccessingSecurityScopedResource() } }
        var updated = state
        updated.bookmark = try folder.bookmarkData(options: .minimalBookmark)
        try JSONEncoder().encode(updated).write(to: file, options: .atomic)
    }

    private static func state(of file: URL) throws -> LinkedWorkspaceState {
        guard try regularFile(at: file) else { throw LinkedWorkspaceError.invalidState }
        let state = try JSONDecoder().decode(LinkedWorkspaceState.self, from: Data(contentsOf: file))
        guard state.version == 1 else { throw LinkedWorkspaceError.invalidState }
        return state
    }

    private static func providerComponents(of state: LinkedWorkspaceState) throws -> [String]? {
        do {
            if let (source, _) = try resolvedSource(of: state, allowMissing: true) {
                return normalizedComponents(of: source)
            }
            return nil
        } catch let error as NSError
            where error.domain == NSCocoaErrorDomain && error.code == NSFileReadNoPermissionError {
            guard let path = storedPath(in: state.bookmark) else { throw error }
            return normalizedComponents(of: URL(fileURLWithPath: path))
        }
    }

    private static func resolvedSource(
        of state: LinkedWorkspaceState, allowMissing: Bool
    ) throws -> (URL, stale: Bool)? {
        var stale = false
        do {
            let url = try URL(resolvingBookmarkData: state.bookmark, options: .withoutUI, bookmarkDataIsStale: &stale)
            guard url.isFileURL else { throw LinkedWorkspaceError.invalidState }
            return (url, stale)
        } catch let error as NSError where allowMissing && isMissingBookmarkTarget(error, bookmark: state.bookmark) {
            return nil
        }
    }

    private static func isMissingBookmarkTarget(_ error: NSError, bookmark: Data) -> Bool {
        guard error.domain == NSCocoaErrorDomain,
              error.code == NSFileNoSuchFileError || error.code == NSFileReadNoSuchFileError else { return false }
        return URL.resourceValues(forKeys: [], fromBookmarkData: bookmark) != nil
    }

    private static func isRenamedBookmark(_ bookmark: Data, resolved: URL) -> Bool {
        guard let original = storedPath(in: bookmark) else { return false }
        return normalizedComponents(of: URL(fileURLWithPath: original)) != normalizedComponents(of: resolved)
    }

    private static func storedPath(in bookmark: Data) -> String? {
        URL.resourceValues(forKeys: [.pathKey], fromBookmarkData: bookmark)?.path
    }

    private static func normalizedComponents(of url: URL) -> [String] {
        var parts = url.resolvingSymlinksInPath().standardizedFileURL.pathComponents.map {
            $0.precomposedStringWithCanonicalMapping.lowercased()
        }
        if parts.count >= 3, parts[0] == "/", parts[1] == "private",
           ["var", "tmp", "etc"].contains(parts[2]) {
            parts.remove(at: 1)
        }
        return parts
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
