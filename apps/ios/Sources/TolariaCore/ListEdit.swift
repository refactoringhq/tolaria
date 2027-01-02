import Foundation

/// The caller retains the original gesture through queueing, refresh and Retry.
/// An accepted write can only acknowledge its own recovery, never resubmit.
enum ListEdit {
    case flag(FlagEdit)
    case bulk(ListAdmission, VaultBulkAction)
    case delete(ListAdmission)
    case move(NoteMove)
    case moveNotes(NoteBatchMove)
    case reorder(FavoriteMove)

    enum Step {
        case submit(VaultOperation)
        case finished(VaultFeedback?)
        case unchanged
    }

    var target: ListAdmission {
        switch self {
        case .reorder(let move): move.target
        case .move(let move): move.target
        case .moveNotes(let move): move.target
        case .flag(let edit): ListAdmission(vault: edit.vault, notes: [edit.note])
        case .bulk(let request, _), .delete(let request): request
        }
    }

    func resolve(
        in active: String?, library: Library, accepted record: UUID? = nil, after change: VaultChange? = nil
    ) throws -> Step {
        guard active == target.vault else { throw FlagEdit.Changed() }
        if let record {
            guard let change, change.completedSubmission == record else {
                throw FlagEdit.Changed()
            }
            return try recovered(change, library: library)
        }
        return try plan(in: active, library: library)
    }

    private func plan(in active: String?, library: Library) throws -> Step {
        switch self {
        case .reorder(let move): return try move.plan(in: active, library: library)
        case .move(let move): return try move.plan(in: active, library: library)
        case .moveNotes(let move): return try move.plan(in: active, library: library)
        case .flag(let edit):
            return try edit.operation(in: active, library: library).map(Step.submit) ?? .unchanged
        case .delete(let request):
            guard let operation = request.deletion(in: active, library: library) else { throw FlagEdit.Changed() }
            return .submit(operation)
        case .bulk(let request, let action):
            return try request.plan(action, in: active, library: library)
        }
    }

    private func recovered(_ change: VaultChange, library: Library) throws -> Step {
        switch self {
        case .reorder(let move):
            _ = try move.verifiedChanges(change, library: library)
            return .finished(nil)
        case .move(let move): return try move.recovered(change, library: library)
        case .moveNotes(let move): return try move.recovered(change, library: library)
        case .flag(let edit):
            return try edit.recovered(change, library: library)
        case .delete(let request):
            let paths = request.notes.map(\.path)
            guard change.deleted == Set(paths), paths.allSatisfy({ library[$0] == nil }) else {
                throw FlagEdit.Changed()
            }
            return .finished(VaultFeedback(.bulk(paths: paths, action: .delete), result: change))
        case .bulk(let request, let action):
            return try request.recovered(action, change: change, library: library)
        }
    }
}

private extension FlagEdit {
    func recovered(_ change: VaultChange, library: Library) throws -> ListEdit.Step {
        if key == "_favorite" {
            guard following(self, receipt: change, library: library) != nil else { throw FlagEdit.Changed() }
            return .finished(nil)
        }
        guard let notice = feedback(after: change, library: library) else { throw FlagEdit.Changed() }
        return .finished(notice)
    }
}

private extension ListAdmission {
    func plan(_ action: VaultBulkAction, in active: String?, library: Library) throws -> ListEdit.Step {
        guard action != .delete, current(in: active, library: library) else { throw FlagEdit.Changed() }
        if notes.contains(where: \.invalidFrontmatter) { throw NotePropertyError.invalidHeader }
        return .submit(.bulk(paths: notes.map(\.path), action: action))
    }

    func recovered(_ action: VaultBulkAction, change: VaultChange, library: Library) throws -> ListEdit.Step {
        guard action != .delete else { throw FlagEdit.Changed() }
        let key = action == .organize ? "_organized" : "_archived"
        var expected: Set<String> = []
        for note in notes {
            let after = try note.setting(key, to: String(action != .restore))
            guard library[note.path]?.source.utf8.elementsEqual(after.utf8) == true else { throw FlagEdit.Changed() }
            if !note.source.utf8.elementsEqual(after.utf8) { expected.insert(note.path) }
        }
        guard !expected.isEmpty, expected == change.changedPaths else { throw FlagEdit.Changed() }
        let operation = VaultOperation.bulk(paths: notes.map(\.path), action: action)
        return .finished(VaultFeedback(operation, result: change))
    }
}
