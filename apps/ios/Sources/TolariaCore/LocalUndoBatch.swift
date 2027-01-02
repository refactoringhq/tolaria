import Foundation

/// A batch can replace a note whose earlier Undo requires an exact identity.
/// Observe members independently. A missed or superseded write must never bridge a gap.
struct LocalUndoBatch {
    private struct Member {
        let oldPath: String
        let path: String
        let capture: LocalVersionCapture

        var key: String {
            // Keep the existing key for stationary notes. Bind a relocation
            // to both endpoints, neither of which may contain a NUL byte.
            let pair = oldPath.utf8.elementsEqual(path.utf8) ? path : oldPath + "\0" + path
            return textRecoveryDigest(Data(pair.utf8))
        }

        func replacement(
            of prior: LocalVersionProof, undo: Bool, in continuity: LocalUndoContinuity
        ) -> LocalVersionProof? {
            guard prior.before.device == prior.after.device, prior.before.number != prior.after.number,
                  let actual = capture.proof(record: prior.record) else { return nil }
            let source = undo ? path : oldPath
            let initial = undo ? prior.after : prior.before
            let expected = continuity.current(initial, at: source)
            if actual.before == expected { return actual }
            guard expected == initial,
                  continuity.replacements?.matches(initial, at: source, observed: actual.before) == true else {
                return nil
            }
            return actual
        }
    }

    private let members: [URL: Member]
    private let record: UUID
    private let file: URL

    init?(_ executor: VaultPlanExecutor) {
        let plan = executor.plan
        guard Self.supports(plan),
              let record = UUID(uuidString: executor.record.lastPathComponent),
              let file = try? workspaceFileURL(root: executor.record, path: "undo-batch.json") else { return nil }
        let root = executor.store.root
        var entries = [URL: Member]()
        for edit in plan.edits {
            let destination = plan.moved[edit.oldPath] ?? edit.oldPath
            let path = executor.textAtOldPaths ? edit.oldPath : edit.path
            guard destination.utf8.elementsEqual(edit.path.utf8),
                  let url = try? workspaceFileURL(root: root, path: path) else { return nil }
            let capture = LocalVersionCapture(root: root, path: path)
            entries[url.standardizedFileURL] = Member(oldPath: edit.oldPath, path: edit.path, capture: capture)
        }
        guard entries.count == plan.edits.count else { return nil }
        members = entries
        self.record = record
        self.file = file
    }

    private static func supports(_ plan: VaultOperationPlan) -> Bool {
        guard plan.preferences == nil, (1...100).contains(plan.edits.count) else { return false }
        if plan.transfers.isEmpty { return plan.moved.isEmpty && plan.edits.count > 1 }
        return !plan.moved.isEmpty && plan.created.isEmpty && plan.deleted.isEmpty
    }

    func observe(_ file: URL) -> (() -> Void)? {
        members[file.standardizedFileURL]?.capture.observe(file)
    }

    func publish() {
        var evidence = [String: LocalVersionProof]()
        for member in members.values {
            evidence[member.key] = member.capture.proof(record: record)
        }
        guard !evidence.isEmpty else { return }
        try? JSONEncoder().encode(evidence).write(to: file, options: .withoutOverwriting)
    }

    private var published: [String: LocalVersionProof]? {
        guard let data = try? LocalVersionFile.read(file, limit: 64 * 1024),
              let evidence = try? JSONDecoder().decode([String: LocalVersionProof].self, from: data),
              evidence.count <= members.count else { return nil }
        return evidence
    }

    /// The original batch journal is immutable. Only a witnessed member can
    /// be the starting point of a later replacement chain.
    var appliedMembers: [String: LocalVersionIdentity] {
        guard let evidence = published else { return [:] }
        var result = [String: LocalVersionIdentity]()
        for member in members.values {
            guard let proof = evidence[member.key], proof.record == record,
                  proof.before.device == proof.after.device, proof.before.number != proof.after.number else { continue }
            result[member.path] = proof.after
        }
        return result
    }

    func updating(_ continuity: LocalUndoContinuity, undo: Bool) -> LocalUndoContinuity? {
        guard let evidence = published else { return nil }
        var updated = continuity
        var bindings = [String: LocalVersionProof]()
        for member in members.values {
            guard let prior = evidence[member.key], prior.record == record,
                  let actual = member.replacement(of: prior, undo: undo, in: continuity) else { continue }
            let destination = undo ? member.oldPath : member.path
            let target = undo ? prior.before : prior.after
            updated.replacements?.cover(undo ? prior.after : prior.before, at: undo ? member.path : member.oldPath,
                                        observed: actual.before)
            updated.record(actual, path: destination, target: target, batch: true)
            bindings[destination] = LocalVersionProof(record: record, before: target, after: actual.after)
        }
        updated.replacements?.register(bindings, for: record)
        return updated
    }
}
