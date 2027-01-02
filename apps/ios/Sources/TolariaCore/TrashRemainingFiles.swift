import Foundation

extension TrashItem {
    /// A folder is one transfer. Do not approve a new signature for an unrelated archive.
    func checkArchive(in directory: URL, plan: VaultOperationPlan) throws {
        let transfer = plan.transfers[try transferIndex(in: plan)]
        let file = try workspaceFileURL(root: directory, path: record.uuidString + "/" + archive.uuidString)
        guard transfer.before.directory == (child != nil), try workspaceEntryFingerprint(file) == transfer.before,
              transfer.after == transfer.before else { throw WorkspaceFileError.externalChange }
    }

    fileprivate func transferIndex(in plan: VaultOperationPlan) throws -> Int {
        let index = plan.transfers.firstIndex { transfer in
            guard case .archive(let id) = transfer.destination, case .file(let name) = transfer.source else {
                return false
            }
            let original = child.map { name + "/" + $0 } ?? name
            return id == archive && original.utf8.elementsEqual(path.utf8)
        }
        guard let index else { throw WorkspaceTextRecoveryError.invalidRecord }
        return index
    }
}

extension TrashItem {
    /// The purge marker stays published until this replacement succeeds. Replaying a purge that
    /// already revised the record is harmless, including a folder left with only attachments.
    func reviseDeletion(in directory: URL) throws {
        let file = try workspaceFileURL(root: directory, path: record.uuidString + "/plan.json")
        var plan = try JSONDecoder().decode(VaultOperationPlan.self, from: Data(contentsOf: file))
        guard plan.deleted.contains(path) else { return }
        guard case .remove(let items) = plan.trash, items.contains(self) else {
            throw WorkspaceTextRecoveryError.invalidRecord
        }
        let index = try transferIndex(in: plan)
        if child == nil {
            plan.transfers.remove(at: index)
        } else {
            plan.transfers[index] = try remainingFolder(plan.transfers[index], in: directory)
        }
        let remaining = items.filter { $0 != self }
        plan.trash = remaining.isEmpty ? .retainedFolder(vault) : .remove(remaining)
        plan.deleted.remove(path)
        try JSONEncoder().encode(plan).write(to: file, options: .atomic)
    }

    private func remainingFolder(_ transfer: VaultTransfer, in directory: URL) throws -> VaultTransfer {
        let path = record.uuidString + "/" + archive.uuidString
        let folder = try workspaceFileURL(root: directory, path: path)
        var revised = try VaultTransfer(from: transfer.source, to: transfer.destination, observing: folder)
        guard revised.before.directory else { throw WorkspaceFileError.externalChange }
        revised.after = revised.before
        return revised
    }
}
