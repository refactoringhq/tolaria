import Foundation

extension VaultOperations {
    func importMarkdown(_ review: MarkdownImport, selected: Set<Int>) throws -> VaultChange {
        guard root.standardizedFileURL == review.vault.root.standardizedFileURL else {
            throw MarkdownImport.Failure.stale
        }
        let selection = try review.selection(selected)
        try Task.checkCancellation()
        return try coordinate { history in
            try history.submit(tracking: true, id: selection.id) { record in
                try selection.stage(in: history.store.root, record: record)
            }
        }
    }
}

extension MarkdownImport.Selection {
    func stage(in root: URL, record: URL) throws -> VaultOperationPlan {
        var inventory = try destination.inventory(in: root)
        var plan = VaultOperationPlan()
        plan.batchRoot = destination.root
        var originals: [String: LocalVersionIdentity] = [:]
        for file in files {
            try Task.checkCancellation()
            let name = (file.path as NSString).lastPathComponent
            guard try inventory.reserve(name).utf8.elementsEqual(file.path.utf8) else {
                throw MarkdownImport.Failure.stale
            }
            let archived = try plan.stageNewFile(file.data, path: file.path, record: record)
            guard let identity = LocalVersionIdentity(archived) else { throw WorkspaceFileError.externalChange }
            originals[file.path] = identity
        }
        plan.importProof = MarkdownImportProof(destination: destination, originals: originals)
        if protect {
            try VaultUploadProtection(directory: record.deletingLastPathComponent()).remember(plan.created)
        }
        return plan
    }
}

struct MarkdownImportProof: Codable {
    let destination: MarkdownImportDestination
    let originals: [String: LocalVersionIdentity]
}

extension VaultOperationPlan {
    func validateBatchTransfer(_ transfer: VaultTransfer) throws {
        guard case .file(let path) = transfer.destination else { throw WorkspaceTextRecoveryError.invalidRecord }
        switch transfer.source {
        case .file(let from):
            guard moved[from] == path else { throw WorkspaceTextRecoveryError.invalidRecord }
        case .archive:
            guard created.contains(path), importProof?.originals[path] != nil else {
                throw WorkspaceTextRecoveryError.invalidRecord
            }
        }
    }
}

extension VaultPlanExecutor {
    /// An atomic edit followed by Undo may legitimately replace an inode. Only
    /// the editor's recorded continuity may attest that this is the same copy.
    func verifyImport(_ transfer: VaultTransfer, at file: URL) throws {
        guard let proof = plan.importProof else { return }
        guard case .file(let path) = transfer.destination, let original = proof.originals[path] else {
            throw WorkspaceTextRecoveryError.invalidRecord
        }
        _ = try proof.destination.checkedFolder(in: store.root)
        let actual = continuity.current(original, at: path)
        guard actual.matchesTransfer(at: file) else { throw WorkspaceFileError.externalChange }
    }
}
