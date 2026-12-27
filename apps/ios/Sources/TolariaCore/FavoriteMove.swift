import Foundation

/// A move is relative to the order shown when the menu opened. Never infer
/// a replacement neighbor from a changed index during Retry.
struct FavoriteMove: Sendable {
    let vault: String
    let notes: [Note]
    let path: String
    let offset: Int

    var target: ListAdmission { ListAdmission(vault: vault, notes: notes) }

    func plan(in active: String?, library: Library) throws -> ListEdit.Step {
        guard target.current(in: active, library: library),
              notes.map(\.path) == library.favorites.map(\.path) else { throw FlagEdit.Changed() }
        guard !notes.contains(where: \.invalidFrontmatter) else { throw NotePropertyError.invalidHeader }
        guard let index = notes.firstIndex(where: { $0.path == path }), [-1, 1].contains(offset),
              notes.indices.contains(index + offset) else { return .unchanged }
        return .submit(.favorites(.move(path, offset)))
    }

    func revisions() throws -> [VaultRevision] {
        let paths = notes.map { $0.path.lowercased() }
        guard Set(paths).count == notes.count, notes.allSatisfy({ $0.favorite && !$0.archived }) else {
            throw WorkspaceFileError.invalidPath
        }
        return try FavoriteMutation.reorder(path, by: offset, in: notes)
    }

    /// Check the full order as well as the receipt before acknowledging a
    /// published change or advancing any later gestures through this edit.
    func verifiedChanges(_ change: VaultChange, library: Library) throws -> [String: Data] {
        let expected = try revisions()
        let edited = expected.filter { $0.before != $0.after }
        guard change.completedSubmission != nil, !edited.isEmpty,
              Set(edited.map(\.path)) == change.changedPaths,
              edited.count == change.submittedFlags.count,
              expected.map(\.path) == library.favorites.map(\.path) else { throw FlagEdit.Changed() }
        for item in expected {
            guard library[item.path]?.source.utf8.elementsEqual(item.after) == true else { throw FlagEdit.Changed() }
        }
        return try originalBytes(edited, matching: change.submittedFlags)
    }

    private func originalBytes(_ edited: [VaultRevision], matching saved: [VaultRevision]) throws -> [String: Data] {
        var original: [String: Data] = [:]
        for (intent, actual) in zip(edited, saved) {
            guard intent.path == actual.path, actual.oldPath == actual.path,
                  intent.before == actual.before, intent.after == actual.after else { throw FlagEdit.Changed() }
            original[intent.path] = intent.before
        }
        return original
    }
}

extension ListEdit {
    /// A retry must include unchanged members even though the journal omits them.
    var orderReadback: [ListNoteReadback]? {
        guard case .reorder(let move) = self else { return nil }
        return move.notes.map(ListNoteReadback.init)
    }
}
