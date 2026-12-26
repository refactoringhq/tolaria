import Foundation

/// Recheck the requested flag against the original note after draft saves
/// and journal recovery. A changed note must never be edited by a stale alert.
struct FlagEdit: Sendable {
    struct Changed: Error {}

    let vault: String
    let note: Note
    let key: String
    let enabled: Bool

    func operation(in active: String?, library: Library) throws -> VaultOperation? {
        guard active == vault, let field else { return nil }
        guard let latest = library[note.path] else { throw Changed() }
        if latest.invalidFrontmatter { throw NotePropertyError.invalidHeader }
        guard latest[keyPath: field] != enabled else { return nil }
        let expected = ListAdmission(vault: vault, notes: [note])
        guard expected.current(in: active, library: library) else { throw Changed() }
        return try plan()
    }

    /// Only a recovered change matching this exact revision gets an Undo notice.
    func feedback(after change: VaultChange, library: Library) -> VaultFeedback? {
        guard change.changedPaths == [note.path], let latest = library[note.path],
              let operation = try? plan(), case .revision(let revision) = operation,
              revision.after.utf8.elementsEqual(latest.source.utf8) else { return nil }
        return VaultFeedback(operation, result: change)
    }

    private func plan() throws -> VaultOperation {
        if key == "_favorite" { return .favorites(.set(note.path, enabled)) }
        let updated = try note.setting(key, to: String(enabled))
        return .revise(path: note.path, before: note.source, after: updated)
    }

    private var field: KeyPath<Note, Bool>? {
        switch key {
        case "_archived": \.archived
        case "_organized": \.organized
        case "_favorite": \.favorite
        default: nil
        }
    }
}
