import Foundation

/// A review contains the exact preimages and postimages that the user saw.
/// Only selected entries get private slots in this vault’s operation history.
struct VaultReplacement: Sendable {
    enum Failure: Error { case invalid, limit }

    struct Line: Sendable {
        let before: String
        let after: String
        let count: Int
    }

    struct Change: Identifiable, Sendable {
        let lines: [Line]
        let revision: VaultRevision
        let identity: LocalVersionIdentity

        init(lines: [Line], note: Note, content: String, in root: URL) throws {
            let file = try workspaceFileURL(root: root, path: note.path)
            let revision = VaultRevision(note: note, content: content, path: note.path)
            guard let identity = LocalVersionIdentity(file),
                  try LocalVersionFile.read(file, limit: revision.before.count) == revision.before,
                  LocalVersionIdentity(file) == identity else { throw WorkspaceFileError.externalChange }
            self.lines = lines
            self.revision = revision
            self.identity = identity
        }

        var path: String { revision.path }
        var id: String { path }
        var count: Int { lines.reduce(0) { $0 + $1.count } }
    }

    let id = UUID()
    let root: WorkspaceDirectoryIdentity
    let changes: [Change]

    func count(in selection: Set<String>) -> Int {
        changes.reduce(0) { $0 + (selection.contains($1.path) ? $1.count : 0) }
    }

    func verifies(_ result: VaultChange, selected: Set<String>, in library: Library) -> Bool {
        guard result.completedSubmission == id, result.changedPaths == selected,
              !selected.isEmpty else { return false }
        let included = changes.filter { selected.contains($0.path) }
        return included.count == selected.count && included.allSatisfy { change in
            guard let note = library[change.path], note.path.utf8.elementsEqual(change.path.utf8) else { return false }
            return note.source.utf8.elementsEqual(change.revision.after)
        }
    }

    fileprivate func verify(_ slots: ReplacementSlots?, selection: Set<String>) throws {
        let eligible = changes.filter { selection.contains($0.path) }
        guard let slots, slots.entries.count == eligible.count,
              zip(slots.entries, eligible).allSatisfy({ $0.original == $1.identity }) else {
            throw WorkspaceFileError.externalChange
        }
    }

    fileprivate func plan(_ selection: Set<String>, at path: URL) throws -> VaultOperationPlan {
        try root.requireMatch(path)
        let edits = changes.filter { selection.contains($0.path) }.map(\.revision)
        guard !edits.isEmpty, edits.count == selection.count,
              Set(edits.map(\.path)) == selection else { throw Failure.invalid }
        var names = DirectoryNames()
        for edit in edits {
            try names.requireSpelling(of: edit.path, in: path)
            try ListNoteReadback.requireIndexed(edit.path, in: path)
        }
        var plan = VaultOperationPlan()
        plan.relocationRoot = root
        plan.edits = edits
        return plan
    }
}

extension VaultOperations {
    func replace(_ review: VaultReplacement, selected: Set<String>) throws -> VaultChange {
        try Task.checkCancellation()
        return try coordinate { history in
            try history.submit(tracking: true, id: review.id) { record in
                var plan = try review.plan(selected, at: history.store.root)
                try plan.stageReplacement(in: history.store.root, record: record)
                try review.verify(plan.replacement, selection: selected)
                return plan
            }
        }
    }
}
