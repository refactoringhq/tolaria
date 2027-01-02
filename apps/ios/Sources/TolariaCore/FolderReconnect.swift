import Foundation

/// A reconnect is authorized for exactly the selected working copy and its
/// existing grant. It cannot install a folder, select a vault, or run a merge.
struct FolderReconnect: Sendable {
    enum Failure: Error { case differentFolder }

    let vault: Vault
    private let workingCopy: WorkspaceDirectoryIdentity
    private let grant: LocalVersionIdentity
    private let digest: String

    init(vault: Vault, config: VaultCatalogFile) throws {
        try Task.checkCancellation()
        let current = try FolderGrant(vault: vault, config: config)
        self.vault = vault
        workingCopy = try WorkspaceDirectoryIdentity(vault.root)
        grant = current.identity
        digest = current.digest
    }

    func apply(_ selection: URL, config: VaultCatalogFile) throws {
        try Task.checkCancellation()
        guard selection.isFileURL else { throw Failure.differentFolder }
        let current = try workspaceMutationLock.withLock { try checkedGrant(config) }
        let scoped = selection.startAccessingSecurityScopedResource()
        defer { if scoped { selection.stopAccessingSecurityScopedResource() } }

        // A provider can block on bookmark creation. Never hold the local
        // writer lock during that request or wait for coordination under it.
        let authorization = try current.authorization(for: selection)
        try workspaceMutationLock.withLock {
            let latest = try checkedGrant(config)
            try authorization.folder.requireMatch(selection)
            try Task.checkCancellation()
            try authorization.data.write(to: latest.bookmark.file, options: .atomic)
        }
    }

    private func checkedGrant(_ config: VaultCatalogFile) throws -> FolderGrant {
        try workingCopy.requireMatch(vault.root)
        let current = try FolderGrant(vault: vault, config: config)
        guard grant == current.identity, digest == current.digest else { throw WorkspaceFileError.externalChange }
        return current
    }
}

private struct FolderGrant {
    let bookmark: LocalBookmark
    let identity: LocalVersionIdentity
    let digest: String
    private let state: LinkedWorkspaceState

    init(vault: Vault, config: VaultCatalogFile) throws {
        // Recovery via the catalog backup can describe an older active vault.
        // Never renew a grant on its authority or run checkout cleanup here.
        let primary = try config.location("git-vaults.json")
        guard LocalVersionIdentity(primary) != nil else { throw WorkspaceFileError.invalidPath }
        let catalog = try JSONDecoder().decode(VaultCatalog.self, from: Data(contentsOf: primary))
        guard vault.repositoryURL == nil, try catalog.library(home: config.home).active == vault else {
            throw WorkspaceFileError.externalChange
        }
        try requireWorkspaceMutationRoot(vault.root)
        bookmark = try LocalBookmark(home: config.home, vault: vault)
        guard let before = LocalVersionIdentity(bookmark.file) else { throw WorkspaceFileError.invalidPath }
        let data = try Data(contentsOf: bookmark.file)
        state = try JSONDecoder().decode(LinkedWorkspaceState.self, from: data)
        guard state.version == 1, state.identity != nil, !state.bookmark.isEmpty,
              LocalVersionIdentity(bookmark.file) == before else { throw LinkedWorkspaceError.invalidState }
        identity = before
        digest = textRecoveryDigest(data)
    }

    func authorization(for selection: URL) throws -> FolderAuthorization {
        try requireWorkspaceMutationRoot(selection)
        let folder = try WorkspaceDirectoryIdentity(selection)
        guard let expected = state.identity, try LinkedFolderIdentity(selection) == expected else {
            throw FolderReconnect.Failure.differentFolder
        }
        if case .none = try bookmark.match(selection) { throw FolderReconnect.Failure.differentFolder }
        return try FolderAuthorization(selection, identity: folder, replacing: state)
    }
}

private struct FolderAuthorization {
    let folder: WorkspaceDirectoryIdentity
    let data: Data

    init(_ selection: URL, identity: WorkspaceDirectoryIdentity, replacing prior: LinkedWorkspaceState) throws {
        try Task.checkCancellation()
        try identity.requireMatch(selection)
        var updated = prior
        updated.bookmark = try selection.bookmarkData(options: .minimalBookmark)
        var stale = false
        let resolved = try URL(resolvingBookmarkData: updated.bookmark, options: .withoutUI,
                               bookmarkDataIsStale: &stale)
        guard resolved.isFileURL, !stale else { throw LinkedWorkspaceError.invalidState }
        let scoped = resolved.startAccessingSecurityScopedResource()
        defer { if scoped { resolved.stopAccessingSecurityScopedResource() } }
        try Self.verify(resolved, identity: identity)
        folder = identity
        data = try JSONEncoder().encode(updated)
    }

    private static func verify(_ folder: URL, identity: WorkspaceDirectoryIdentity) throws {
        var problem: NSError?
        var outcome: Result<Void, Error>?
        NSFileCoordinator().coordinate(readingItemAt: folder, options: [], error: &problem) { url in
            outcome = Result {
                try Task.checkCancellation()
                try requireWorkspaceMutationRoot(url)
                try identity.requireMatch(url)
                let access = try url.resourceValues(forKeys: [.isReadableKey, .isWritableKey])
                guard access.isReadable == true, access.isWritable == true else {
                    throw CocoaError(.fileWriteNoPermission)
                }
            }
        }
        if let problem { throw problem }
        guard let outcome else { throw WorkspaceFileError.coordinationFailed }
        try outcome.get()
    }
}
