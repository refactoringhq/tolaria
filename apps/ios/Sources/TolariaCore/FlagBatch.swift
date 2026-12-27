import Foundation

/// A list command whose complete write set is known without scanning the vault.
/// Paths are reserved in a stable order. Revisions retain the user's list order.
struct FlagBatch: Sendable {
    let flags: [FlagEdit]
    let paths: [String]

    init?(_ edit: ListEdit) {
        switch edit {
        case .flag(let flag) where flag.isIndependent:
            flags = [flag]
        case .bulk(let request, let action) where action != .delete && !request.notes.isEmpty:
            let key = action == .organize ? "_organized" : "_archived"
            flags = request.notes.map {
                FlagEdit(vault: request.vault, note: $0, key: key, enabled: action != .restore)
            }
        default: return nil
        }
        paths = flags.map { $0.note.path.lowercased() }.sorted()
    }
}

/// Destructive requests keep the original selection, even after an earlier
/// flag on the same path succeeds. They never inherit a replacement revision.
enum ListReadBatch: Sendable {
    case flags(FlagBatch)
    case deletion([Note])
    case favorite(FlagEdit, Library)
    case reorder(FavoriteMove)

    // This key cannot name a Markdown file. The index includes archived favorites.
    private static let favoriteOrder = "/favorite-order"

    init?(_ edit: ListEdit, indexed library: Library? = nil) {
        if case .reorder(let move) = edit, library != nil {
            self = .reorder(move)
        } else if case .delete(let selection) = edit, !selection.notes.isEmpty {
            self = .deletion(selection.notes)
        } else if case .flag(let flag) = edit, flag.key == "_favorite", let library {
            self = .favorite(flag, library)
        } else if let batch = FlagBatch(edit) {
            self = .flags(batch)
        } else {
            return nil
        }
    }

    var paths: [String] {
        switch self {
        case .flags(let batch):
            let changesMembership = batch.flags.contains { $0.key == "_archived" && $0.note.favorite }
            return changesMembership ? [Self.favoriteOrder] + batch.paths : batch.paths
        case .reorder(let move):
            return ([Self.favoriteOrder] + move.notes.map { $0.path.lowercased() }).sorted()
        case .favorite(let flag, _): return [Self.favoriteOrder, flag.note.path.lowercased()].sorted()
        case .deletion(let notes):
            let shared = notes.contains(where: \.favorite) ? [Self.favoriteOrder] : []
            return (shared + notes.map { $0.path.lowercased() }).sorted()
        }
    }

    /// A blocked command reserves its remaining paths too. With A, AB, B, C
    /// queued, C can proceed, but B must not overtake AB.
    static func eligible(_ jobs: [(UUID, Self)]) -> [(UUID, Self)] {
        var occupied = Set<String>()
        return jobs.filter { _, batch in
            defer { occupied.formUnion(batch.paths) }
            return occupied.isDisjoint(with: batch.paths)
        }
    }
}

extension ListEdit {
    /// Carry a queued gesture across our own save only. A reload, a replacement
    /// at the same path or an Undo must never authorize editing another revision.
    func following(_ prior: ListEdit, receipt: VaultChange, library: Library) -> Self? {
        if case .flag(let flag) = self, case .flag(let first) = prior {
            return flag.following(first, receipt: receipt, library: library).map(Self.flag)
        }
        guard target.vault == prior.target.vault, receipt.completedSubmission != nil else { return nil }
        guard let updated = prior.verifiedMembers(receipt, library: library) else { return nil }
        return replacingVerifiedNotes { note in
            guard let before = updated[note.path], note.source.utf8.elementsEqual(before) else { return nil }
            return library[note.path]
        }
    }

    private func verifiedMembers(_ receipt: VaultChange, library: Library) -> [String: Data]? {
        if case .flag(let first) = self, first.key == "_favorite" {
            guard first.following(first, receipt: receipt, library: library) != nil else { return nil }
            return [first.note.path: Data(first.note.source.utf8)]
        }
        if case .reorder(let move) = self {
            return try? move.verifiedChanges(receipt, library: library)
        }
        return FlagBatch(self)?.verifiedChanges(receipt, library: library)
    }

    private func replacingVerifiedNotes(using successor: (Note) -> Note?) -> Self? {
        switch self {
        case .flag(let flag):
            guard let note = successor(flag.note) else { return nil }
            return .flag(FlagEdit(vault: flag.vault, note: note, key: flag.key, enabled: flag.enabled))
        case .reorder(let move):
            guard move.notes.contains(where: { successor($0) != nil }) else { return nil }
            let rows = move.notes.map { successor($0) ?? $0 }
            return .reorder(FavoriteMove(vault: move.vault, notes: rows, path: move.path, offset: move.offset))
        case .bulk(let request, let action) where action != .delete:
            guard request.notes.contains(where: { successor($0) != nil }) else { return nil }
            let notes = request.notes.map { successor($0) ?? $0 }
            return .bulk(ListAdmission(vault: request.vault, notes: notes), action)
        default: return nil
        }
    }
}

private extension FlagBatch {
    func verifiedChanges(_ receipt: VaultChange, library: Library) -> [String: Data] {
        let changes = Dictionary(grouping: receipt.submittedFlags, by: \.path)
        var verified: [String: Data] = [:]
        for flag in flags {
            let path = flag.note.path
            guard let edits = changes[path], edits.count == 1, let revision = edits.first,
                  revision.oldPath == path, receipt.changedPaths.contains(path),
                  flag.note.source.utf8.elementsEqual(revision.before),
                  let current = library[path], current.source.utf8.elementsEqual(revision.after),
                  let intended = try? flag.note.setting(flag.key, to: String(flag.enabled)),
                  intended.utf8.elementsEqual(revision.after) else { continue }
            verified[path] = revision.before
        }
        return verified
    }
}

/// Limit simultaneous provider reads on large selections. Collect every result
/// before publishing anything, including changes to the in-memory library.
func readListNotes<Input: Sendable, Output: Sendable>(
    _ inputs: [Input], using sample: @escaping @Sendable (Input) async throws -> Output
) async throws -> [Output] {
    try await withThrowingTaskGroup(of: (Int, Output).self) { tasks in
        var results: [(Int, Output)] = []
        for (index, input) in inputs.enumerated() {
            if index >= 8, let value = try await tasks.next() { results.append(value) }
            try Task.checkCancellation()
            tasks.addTask { (index, try await sample(input)) }
        }
        for try await value in tasks { results.append(value) }
        return results.sorted { $0.0 < $1.0 }.map(\.1)
    }
}

extension ListNoteReadback {
    static func readAll(_ requests: [Self], on disk: VaultDisk, checkingBytes: Bool = true) async throws -> [Note] {
        try await readListNotes(requests) { try await $0.readback(on: disk, checkingBytes: checkingBytes) }
    }
}
