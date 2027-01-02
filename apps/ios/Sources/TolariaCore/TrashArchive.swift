import Foundation

extension VaultOperation {
    var removesNotes: Bool {
        switch self {
        case .delete, .bulk(_, .delete): true
        default: false
        }
    }
}

extension TrashDelta {
    func requireVault(_ root: URL) throws {
        let vault = try WorkspaceDirectoryIdentity(root)
        switch self {
        case .remove(let items):
            guard items.first?.vault == vault else {
                throw WorkspaceFileError.externalChange
            }
        case .retainedFolder(let identity):
            guard identity == vault else { throw WorkspaceFileError.externalChange }
        case .restore(let item):
            guard item.vault == vault else { throw WorkspaceFileError.externalChange }
        }
    }
}

extension VaultOperationPlan {
    /// Only explicit note deletions enter Trash. A discarded blank draft or a sync checkout never does.
    mutating func indexTrash(at record: URL, root: URL, catalog: VaultOperationCatalog? = nil) throws {
        guard let identifier = UUID(uuidString: record.lastPathComponent) else {
            throw WorkspaceTextRecoveryError.invalidRecord
        }
        let vault = try WorkspaceDirectoryIdentity(root)
        let items = transfers.flatMap { transfer in
            transfer.trashItems(record: identifier, vault: vault, catalog: catalog)
        }
        if !items.isEmpty { trash = .remove(items) }
    }
}

private extension VaultTransfer {
    func trashItems(record: UUID, vault: WorkspaceDirectoryIdentity,
                    catalog: VaultOperationCatalog?) -> [TrashItem] {
        guard case .file(let name) = source, case .archive(let archive) = destination else { return [] }
        if !before.directory {
            guard name.isMarkdownPath else { return [] }
            return [TrashItem(vault: vault, record: record, archive: archive, path: name, digest: before.digest)]
        }
        guard let catalog else { return [] }
        let prefix = name + "/"
        return catalog.files.values.compactMap { file in
            guard file.path.hasPrefix(prefix), file.path.isMarkdownPath, let source = file.source else { return nil }
            return TrashItem(vault: vault, record: record, archive: archive, path: file.path,
                             digest: textRecoveryDigest(Data(source.utf8)),
                             child: String(file.path.dropFirst(prefix.count)))
        }
    }
}

extension TrashItem {
    func file(in directory: URL) throws -> URL {
        let archivePath = record.uuidString + "/" + archive.uuidString
        let path = child.map { archivePath + "/" + $0 } ?? archivePath
        return try workspaceFileURL(root: directory, path: path)
    }
}

struct TrashArchive {
    let root: URL
    let directory: URL
    let index: TrashIndex

    func items() throws -> [TrashItem] {
        let vault = try WorkspaceDirectoryIdentity(root)
        var items: [TrashItem] = []
        for record in index.records {
            try Task.checkCancellation()
            let batch = try entries(record)
            items.append(contentsOf: batch.filter { $0.vault == vault && index.contains($0) })
        }
        items.sort { first, second in
            if first.removed == second.removed { return first.path < second.path }
            return first.removed > second.removed
        }
        return items
    }

    private func entries(_ record: UUID) throws -> [TrashItem] {
        let path = record.uuidString + "/plan.json"
        let file = try workspaceFileURL(root: directory, path: path)
        let plan = try JSONDecoder().decode(VaultOperationPlan.self, from: Data(contentsOf: file))
        guard case .remove(let items) = plan.trash, items.allSatisfy({ $0.record == record }) else {
            throw WorkspaceTextRecoveryError.invalidRecord
        }
        return items
    }

    func verify(_ item: TrashItem) throws {
        guard try WorkspaceDirectoryIdentity(root) == item.vault, index.contains(item),
              try entries(item.record).contains(item) else { throw WorkspaceFileError.externalChange }
    }

    func note(_ item: TrashItem) throws -> Note {
        try verify(item)
        let file = try item.file(in: directory)
        guard let identity = LocalVersionIdentity(file) else { throw WorkspaceFileError.externalChange }
        let bytes = try Data(contentsOf: file)
        guard LocalVersionIdentity(file) == identity, textRecoveryDigest(bytes) == item.digest,
              let source = workspaceUTF8(bytes) else { throw WorkspaceFileError.externalChange }
        return Note(path: item.path, source: source, modified: identity.modified)
    }
}
