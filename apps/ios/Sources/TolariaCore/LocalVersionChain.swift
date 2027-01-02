import Foundation

struct LocalNoteVersion: Identifiable, Equatable, Sendable {
    let id: UUID
    let source: String
}

struct LocalNoteHistory: Equatable, Sendable {
    let versions: [LocalNoteVersion]
    let partial: Bool
}

/// Only consecutive preimages of this exact file belong in its history.
/// A gap, even in an unrelated large record, might hide a deletion or a rename.
struct LocalVersionChain {
    let path: String
    let source: Data
    let identity: LocalVersionIdentity

    func previous(in directory: URL, undo: [UUID]) throws -> LocalNoteHistory {
        var versions = [LocalNoteVersion]()
        var cursor = source
        var current = identity
        var budget = Budget()
        for id in undo.reversed() {
            try Task.checkCancellation()
            guard let plan = try budget.plan(id, in: directory),
                  let previous = try previousBytes(in: plan, matching: cursor) else {
                return LocalNoteHistory(versions: versions, partial: true)
            }
            if previous == cursor { continue }
            guard let proof = try budget.proof(id, in: directory), proof.after == current else {
                return LocalNoteHistory(versions: versions, partial: true)
            }
            guard let text = workspaceUTF8(previous) else { throw WorkspaceTextRecoveryError.invalidRecord }
            versions.append(LocalNoteVersion(id: id, source: text))
            cursor = previous
            current = proof.before
            if versions.count == 20 { return LocalNoteHistory(versions: versions, partial: true) }
        }
        return LocalNoteHistory(versions: versions, partial: false)
    }

    private struct Budget {
        private var remaining = 8 * 1024 * 1024

        mutating func plan(_ record: UUID, in directory: URL) throws -> VaultOperationPlan? {
            let file = try workspaceFileURL(root: directory, path: record.uuidString + "/plan.json")
            guard let data = try LocalVersionFile.read(file, limit: min(remaining, 2 * 1024 * 1024)) else { return nil }
            remaining -= data.count
            let plan = try JSONDecoder().decode(VaultOperationPlan.self, from: data)
            try plan.validateComposition()
            return plan
        }

        mutating func proof(_ record: UUID, in directory: URL) throws -> LocalVersionProof? {
            let file = try LocalVersionProof.file(record, in: directory)
            guard let data = try? LocalVersionFile.read(file, limit: min(remaining, 1024)) else { return nil }
            remaining -= data.count
            let proof = try JSONDecoder().decode(LocalVersionProof.self, from: data)
            guard proof.record == record, proof.before.device == proof.after.device,
                  proof.before.number != proof.after.number else { return nil }
            return proof
        }
    }

    /// Unrelated records leave the cursor in place. A different identity ends the chain.
    private func previousBytes(in plan: VaultOperationPlan, matching cursor: Data) throws -> Data? {
        guard !changesIdentity(plan) else { return nil }
        let edits = plan.edits.filter { touches($0.oldPath) || touches($0.path) }
        guard let edit = edits.first else { return cursor }
        guard edits.count == 1 else { throw WorkspaceTextRecoveryError.invalidRecord }
        guard isDraft(plan), edit.oldPath.utf8.elementsEqual(path.utf8), edit.path.utf8.elementsEqual(path.utf8),
              edit.after == cursor, edit.before != cursor else { return nil }
        return edit.before
    }

    private func isDraft(_ plan: VaultOperationPlan) -> Bool {
        plan.edits.count == 1 && plan.localFlag == nil && plan.preferences == nil && plan.propertyPath == nil
            && plan.transfers.isEmpty && plan.moved.isEmpty && plan.created.isEmpty && plan.deleted.isEmpty
    }

    private func changesIdentity(_ plan: VaultOperationPlan) -> Bool {
        if plan.deleted.contains(where: touches) || plan.created.contains(where: touches) { return true }
        if plan.moved.contains(where: { touches($0.key) || touches($0.value) }) { return true }
        return plan.transfers.contains { touches($0.source) || touches($0.destination) }
    }

    private func touches(_ location: VaultLocation) -> Bool {
        guard case .file(let name) = location else { return false }
        return touches(name)
    }

    private func touches(_ name: String) -> Bool {
        let target = path.lowercased()
        let candidate = name.lowercased()
        return target == candidate || target.hasPrefix(candidate + "/")
    }
}

enum LocalVersionFile {
    static func read(_ file: URL, limit: Int) throws -> Data? {
        let values = try file.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey])
        guard values.isRegularFile == true, values.isSymbolicLink != true, let size = values.fileSize else {
            throw WorkspaceFileError.invalidPath
        }
        guard size <= limit else { return nil }
        let handle = try FileHandle(forReadingFrom: file)
        defer { try? handle.close() }
        let data = try handle.read(upToCount: size + 1) ?? Data()
        guard data.count == size else { throw WorkspaceFileError.externalChange }
        return data
    }
}
