import Foundation

/// Replaying a draft replaces the file atomically. Only a witnessed replacement may
/// connect the original file at one end of that draft to its new filesystem identity.
/// These links are local to Undo. They never authorize a version preview or restore.
struct LocalUndoContinuity: Codable {
    private struct Link: Codable {
        let record: UUID
        let pathKey: String
        let original: LocalVersionIdentity
        let current: LocalVersionIdentity

        var valid: Bool {
            pathKey.utf8.count == 64 && pathKey.allSatisfy(\.isHexDigit) &&
                original.device == current.device && original.number > 0 && current.number > 0
        }
    }

    private var links: [Link] = []

    init() {}

    init(from decoder: Decoder) throws {
        // Invalid optional evidence must not prevent a vault opening or authorize a new link.
        let box = try decoder.singleValueContainer()
        guard let decoded = try? box.decode([Link].self), decoded.count <= 100 else { return }
        for item in decoded {
            guard item.valid, !links.contains(where: {
                $0.pathKey == item.pathKey && $0.original == item.original
            }) else {
                links = []
                return
            }
            links.append(item)
        }
    }

    func encode(to encoder: Encoder) throws {
        var box = encoder.singleValueContainer()
        try box.encode(links)
    }

    func current(_ original: LocalVersionIdentity, at path: String) -> LocalVersionIdentity {
        let key = textRecoveryDigest(Data(path.utf8))
        return links.first { $0.original == original && $0.pathKey == key }?.current ?? original
    }

    mutating func record(_ draft: LocalUndoDraft) {
        guard let proof = draft.capture.proof(record: draft.record), proof.before == draft.expected else { return }
        let key = textRecoveryDigest(Data(draft.path.utf8))
        let previous = current(draft.target, at: draft.path)
        // A new edit following Undo may use a replacement as its own starting point.
        // Keep both references connected without building an unbounded chain.
        let matching = links.filter { $0.pathKey == key && $0.current == previous }
        links.removeAll { $0.pathKey == key && $0.current == previous }
        var originals = matching.map(\.original)
        if !originals.contains(draft.target) { originals.append(draft.target) }
        for original in originals {
            links.append(Link(record: proof.record, pathKey: key, original: original, current: proof.after))
        }
        links = Array(links.suffix(100))
    }
}

/// Bind exactly one edit to its original immutable proof. A replay without an
/// observed replacement cannot mint new evidence, even if the bytes match.
struct LocalUndoDraft {
    let path: String
    let record: UUID
    let expected: LocalVersionIdentity
    let target: LocalVersionIdentity
    let capture: LocalVersionCapture
    private let file: URL

    static func standaloneEdit(_ plan: VaultOperationPlan) -> VaultRevision? {
        guard plan.edits.count == 1, let edit = plan.edits.first, plan.transfers.isEmpty,
              plan.preferences == nil, edit.oldPath.utf8.elementsEqual(edit.path.utf8) else { return nil }
        return edit
    }

    init?(record: UUID, directory: URL, executor: VaultPlanExecutor) throws {
        guard let edit = Self.standaloneEdit(executor.plan) else { return nil }
        let url = try LocalVersionProof.forUndo(record, in: directory)
        guard FileManager.default.fileExists(atPath: url.path) else {
            if executor.plan.requiresUndoProof == true { throw VaultPlanExecutor.SupersededFile() }
            return nil
        }
        guard let data = try? LocalVersionFile.read(url, limit: 1024),
              let proof = try? JSONDecoder().decode(LocalVersionProof.self, from: data),
              proof.record == record, proof.before.device == proof.after.device,
              proof.before.number != proof.after.number else {
            throw VaultPlanExecutor.SupersededFile()
        }
        self.record = record
        path = edit.path
        file = try workspaceFileURL(root: executor.store.root, path: edit.path)
        let source = executor.undo ? proof.after : proof.before
        expected = executor.continuity.current(source, at: edit.path)
        target = executor.undo ? proof.before : proof.after
        capture = LocalVersionCapture(root: executor.store.root, path: edit.path)
    }

    var unchanged: Bool { LocalVersionIdentity(file) == expected }
}
