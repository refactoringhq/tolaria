import Foundation

/// A batch can replace a note whose earlier Undo requires an exact identity.
/// Observe members independently. A missed or superseded write must never bridge a gap.
struct LocalUndoBatch {
    private struct Member {
        let path: String
        let capture: LocalVersionCapture
        var key: String { textRecoveryDigest(Data(path.utf8)) }
    }

    private let members: [URL: Member]
    private let record: UUID
    private let file: URL

    init?(_ executor: VaultPlanExecutor) {
        let plan = executor.plan
        guard (2...100).contains(plan.edits.count), plan.transfers.isEmpty, plan.preferences == nil,
              let record = UUID(uuidString: executor.record.lastPathComponent),
              let file = try? workspaceFileURL(root: executor.record, path: "undo-batch.json") else { return nil }
        let root = executor.store.root
        var entries = [URL: Member]()
        for edit in plan.edits {
            guard edit.oldPath.utf8.elementsEqual(edit.path.utf8),
                  let url = try? workspaceFileURL(root: root, path: edit.path) else { return nil }
            let capture = LocalVersionCapture(root: root, path: edit.path)
            entries[url.standardizedFileURL] = Member(path: edit.path, capture: capture)
        }
        guard entries.count == plan.edits.count else { return nil }
        members = entries
        self.record = record
        self.file = file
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

    func updating(_ continuity: LocalUndoContinuity, undo: Bool) -> LocalUndoContinuity? {
        guard let data = try? LocalVersionFile.read(file, limit: 64 * 1024),
              let evidence = try? JSONDecoder().decode([String: LocalVersionProof].self, from: data),
              evidence.count <= members.count else { return nil }
        var updated = continuity
        for member in members.values {
            guard let prior = evidence[member.key], prior.record == record,
                  prior.before.device == prior.after.device, prior.before.number != prior.after.number,
                  let actual = member.capture.proof(record: record) else { continue }
            let expected = continuity.current(undo ? prior.after : prior.before, at: member.path)
            guard actual.before == expected else { continue }
            updated.record(actual, path: member.path, target: undo ? prior.before : prior.after, batch: true)
        }
        return updated
    }
}
