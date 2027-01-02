import Foundation

/// A forward import owns only the exact copies it staged. Anything that
/// replaces a copy while the app is closed belongs to the external writer.
extension VaultPlanExecutor {
    struct SupersededImport: Error {}

    func validateImport(completed: Bool = false) throws {
        guard let proof = plan.importProof, !undo else { return }
        let folder = try proof.destination.checkedFolder(in: store.root)
        let names = try FileManager.default.contentsOfDirectory(atPath: folder.path)
        let groups = Dictionary(grouping: names.filter(\.isMarkdownPath)) { $0.stem.lowercased() }
        for transfer in plan.transfers {
            try validateTransfer(transfer, names: groups, completed: completed)
        }
    }

    private func validateTransfer(
        _ transfer: VaultTransfer, names: [String: [String]], completed: Bool
    ) throws {
        let staged = try transfer.source.url(in: store, record: record)
        let file = try transfer.destination.url(in: store, record: record)
        let matches = names[file.lastPathComponent.stem.lowercased()] ?? []
        if !completed && FileManager.default.fileExists(atPath: staged.path) {
            guard matches.isEmpty else { throw SupersededImport() }
            return
        }
        guard matches.count == 1, try ownsCopy(transfer, at: file) else { throw SupersededImport() }
    }

    /// The cursor may lag the last rename. Check every slot, even on a
    /// second interruption during rollback. Never touch an unverified file.
    func withdrawImport(afterStep: (Int) throws -> Void) throws {
        for index in plan.transfers.indices.reversed() {
            let transfer = plan.transfers[index]
            guard let file = try returnable(transfer) else { continue }
            let staged = try transfer.source.url(in: store, record: record)
            try coordinateWorkspaceRelocation(file, staged) {
                guard let current = try returnable(transfer) else { return }
                try relocateWorkspaceEntry(current, staged)
            }
            try afterStep(index)
        }
        try plan.requireBatchRoot(store.root)
    }

    private func returnable(_ transfer: VaultTransfer) throws -> URL? {
        try plan.requireBatchRoot(store.root)
        let staged = try transfer.source.url(in: store, record: record)
        if FileManager.default.fileExists(atPath: staged.path) { return nil }
        let file = try transfer.destination.url(in: store, record: record)
        return try ownsCopy(transfer, at: file) ? file : nil
    }

    private func ownsCopy(_ transfer: VaultTransfer, at file: URL) throws -> Bool {
        do {
            try verifyImport(transfer, at: file)
            guard try workspaceEntryFingerprint(file) == transfer.before else { return false }
            try verifyImport(transfer, at: file)
            return true
        } catch WorkspaceFileError.externalChange {
            return false
        }
    }
}
