import Foundation

/// A prepared switch has no effect on the published selection or current editor.
struct VaultSwitch {
    let target: Vault
    let previous: Vault?
    let opening: VaultOpening
    let link: NoteLink?

    func validate(in catalog: VaultLibrary) throws {
        guard catalog.active == previous, catalog.vaults.contains(target) else {
            throw WorkspaceFileError.externalChange
        }
        try requireWorkspaceMutationRoot(target.root)
        guard let link else { return }
        guard try VaultLinks(catalog.vaults).resolve(link.vault) == target else {
            throw VaultLinkError.unavailableVault
        }
        guard let file = opening.snapshot.files.first(where: { $0.path == link.path }) else {
            throw VaultLinkError.missingFile
        }
        if link.path.lowercased().hasSuffix(".md"), file.source == nil { throw VaultLinkError.missingFile }
        try link.requireFile(in: target, matching: file.source)
    }
}

extension NoteLink {
    /// Check again at commit time. A Files provider or another process may
    /// replace or remove the target while its vault is being indexed.
    func requireFile(in vault: Vault, matching source: String? = nil) throws {
        let manager = FileManager.default
        do {
            let url = try workspaceFileURL(root: vault.root, path: path)
            let attributes = try manager.attributesOfItem(atPath: url.path)
            guard attributes[.type] as? FileAttributeType == .typeRegular,
                  manager.isReadableFile(atPath: url.path) else { throw VaultLinkError.missingFile }
            try verifyContent(at: url, matching: source)
        } catch {
            throw VaultLinkError.missingFile
        }
    }

    private func verifyContent(at url: URL, matching source: String?) throws {
        if path.lowercased().hasSuffix(".md") {
            guard let source else { return }
            let bytes = try Data(contentsOf: url)
            guard bytes.elementsEqual(source.utf8) else { throw VaultLinkError.missingFile }
        } else if AssetReference(path) == nil {
            throw VaultLinkError.missingFile
        }
    }
}
