import Foundation

extension VaultOperationPlan {
    /// Plan every destination first. The executor checks the whole batch
    /// before the first transfer, then applies one link rewrite transaction.
    mutating func moveNotes(_ paths: [String], to folder: String, catalog: VaultOperationCatalog) throws {
        batchRoot = try WorkspaceDirectoryIdentity(catalog.root)
        guard folder.isEmpty || catalog.folders.contains(folder) else { throw WorkspaceFileError.invalidPath }
        guard NoteMoveChoices(paths: paths, occupied: catalog.paths).allows(folder) else {
            throw CocoaError(.fileWriteFileExists)
        }
        for path in paths {
            try Task.checkCancellation()
            guard let file = catalog.files[path], file.path.utf8.elementsEqual(path.utf8),
                  let source = file.source else { throw WorkspaceFileError.externalChange }
            let target = NoteMoveChoices.destination(path, in: folder)
            if target == path { continue }
            _ = try catalog.destination(target)
            let transfer = try VaultTransfer(from: .file(path), to: .file(target), observing: catalog.existing(path))
            guard !transfer.before.directory, transfer.before.digest == textRecoveryDigest(Data(source.utf8)) else {
                throw WorkspaceFileError.externalChange
            }
            transfers.append(transfer)
            moved[path] = target
        }
        edits = try VaultLinkRewrite(catalog: catalog, moved: moved).edits()
    }

    func requireBatchRoot(_ root: URL) throws {
        try (batchRoot ?? relocationRoot)?.requireMatch(root)
        try trash?.requireVault(root)
    }
}

extension VaultOperationPlan {
    /// A later edit to an already moved file must never become the input that authorizes Undo.
    /// The batch only owns the original bytes and the link substitutions it explicitly planned.
    var batchOutput: [String: WorkspaceEntryFingerprint] {
        guard batchRoot != nil else { return [:] }
        var result: [String: WorkspaceEntryFingerprint] = [:]
        for edit in edits {
            result[edit.path] = WorkspaceEntryFingerprint(directory: false, digest: textRecoveryDigest(edit.after))
        }
        return result
    }

    func approvedOutput(
        for transfer: VaultTransfer, observed: WorkspaceEntryFingerprint, rewrites: [String: WorkspaceEntryFingerprint]
    ) -> WorkspaceEntryFingerprint {
        guard batchRoot != nil, case .file(let path) = transfer.destination else { return observed }
        return rewrites[path] ?? transfer.before
    }
}
