import Foundation

/// Publish the decision before unlinking the archive. A crash during cleanup must never
/// leave a live Undo or Redo entry pointing at a permanently removed note.
struct TrashPurge: Codable {
    let items: [TrashItem]
    let records: Set<UUID>
    let retained: Set<UUID>
    // A replay of an older purge has no ownership evidence. Use delayed expiry.
    var replacementPaths: [UUID: String]?

    func clean(in directory: URL) throws {
        try removeMembers(in: directory)
        for record in records {
            let folder = try workspaceFileURL(root: directory, path: record.uuidString)
            if FileManager.default.fileExists(atPath: folder.path) {
                let paths: Set<String> = replacementPaths?[record].map { [$0] } ?? []
                try ReplacementRecovery.release(folder, aborted: false, purging: paths)
            }
        }
    }

    private func removeMembers(in directory: URL) throws {
        for item in items where !records.contains(item.record) {
            try item.removeMember(in: directory)
            if retained.contains(item.record) { try item.reviseDeletion(in: directory) }
        }
    }
}

private extension TrashItem {
    func removeMember(in directory: URL) throws {
        let file = try file(in: directory)
        guard let fingerprint = try workspaceEntryFingerprint(file) else { return }
        guard !fingerprint.directory, fingerprint.digest == digest else {
            throw WorkspaceFileError.externalChange
        }
        try FileManager.default.removeItem(at: file)
    }
}

extension VaultHistoryState {
    mutating func beginPurge(
        _ item: TrashItem, directory: URL, index: URL, load: (UUID) throws -> VaultOperationPlan
    ) throws {
        guard pending == nil, draft == nil, purge == nil, trash?.contains(item) == true else {
            throw WorkspaceFileError.externalChange
        }
        let copies = try matchingRestores(of: item, load: load)
        let changes = try TrashDependencies(item, undo: undo, directory: directory, load: load)
        undo.removeAll { changes.retired.contains($0) }
        redo.removeAll { copies.contains($0) }
        trash?.forget(item)
        guard let released = trash?.release(copies + changes.retired) else {
            throw WorkspaceTextRecoveryError.invalidRecord
        }
        let expired = released.subtracting(undo)
        purge = TrashPurge(items: changes.items, records: expired, retained: changes.retained,
                           replacementPaths: changes.replacementPaths)
        try JSONEncoder().encode(self).write(to: index, options: .atomic)
    }

    private func matchingRestores(
        of item: TrashItem, load: (UUID) throws -> VaultOperationPlan
    ) throws -> [UUID] {
        var paths = Set<String>()
        var removed = Set<UUID>()
        var expired: [UUID] = []
        for record in redo.reversed() {
            let plan = try load(record)
            guard plan.restoresAny(in: removed, original: item) || !plan.changedPaths.isDisjoint(with: paths) else {
                continue
            }
            expired.append(record)
            // Track outputs only. A rename or deletion frees the old name for an unrelated creation.
            paths.subtract(plan.moved.keys)
            paths.subtract(plan.deleted)
            paths.formUnion(plan.moved.values)
            paths.formUnion(plan.created)
            paths.formUnion(plan.edits.map(\.path))
            removed.insert(record)
        }
        return expired
    }

    mutating func completePurge(at directory: URL, index: URL) throws {
        guard let request = purge else { return }
        let referenced = Set(undo + redo).union(trash?.records ?? [])
        guard referenced.isDisjoint(with: request.records),
              request.items.allSatisfy({ trash?.contains($0) == false }) else {
            throw WorkspaceTextRecoveryError.invalidRecord
        }
        try request.clean(in: directory)
        purge = nil
        try JSONEncoder().encode(self).write(to: index, options: .atomic)
    }
}

private extension VaultOperationPlan {
    func restoresAny(in removed: Set<UUID>, original item: TrashItem) -> Bool {
        guard case .restore(let restored) = trash else { return false }
        return restored == item || removed.contains(restored.record)
    }
}
