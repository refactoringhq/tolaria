import Foundation

/// Keep each row's original bytes across list refreshes. Deselecting and
/// selecting again is an explicit choice of the new revision.
struct MarkedNotes {
    private var originals: [String: Note] = [:]
    var paths: Set<String> { Set(originals.keys) }

    init(selecting note: Note? = nil) {
        if let note { originals[note.path] = note }
    }

    mutating func update(_ paths: Set<String>, in library: Library) {
        originals = originals.filter { paths.contains($0.key) }
        for path in paths where originals[path] == nil { originals[path] = library[path] }
    }

    /// Include the full filtered result, even rows outside the lazy rendering window.
    /// update keeps the original bytes for any note the user had already selected.
    mutating func toggleAll(in rows: [Note], library: Library) {
        let visible = Set(rows.map(\.path))
        update(visible.isSubset(of: paths) ? [] : visible, in: library)
    }

    func admission(for order: [String], vault: String) -> ListAdmission? {
        let notes = order.compactMap { originals[$0] }
        guard !notes.isEmpty, notes.count == order.count else { return nil }
        return ListAdmission(vault: vault, notes: notes)
    }
}

/// A pending gesture is tied to the exact rows the user acted on. Changes to
/// other notes are irrelevant. A reused path alone is never permission to edit.
struct ListAdmission {
    let vault: String
    let notes: [Note]

    /// A live editor can prove ownership of one selected revision before the
    /// workspace flushes it. Keep every other row bound to its original bytes.
    func replacingDraft(at path: String, read: (Note) -> Note?) -> Self? {
        guard let index = notes.firstIndex(where: { $0.path == path }) else { return self }
        guard let draft = read(notes[index]), draft.path.utf8.elementsEqual(notes[index].path.utf8) else { return nil }
        var updated = notes
        updated[index] = draft
        return Self(vault: vault, notes: updated)
    }

    /// Called after settling any draft and recovering the journal. Never
    /// turn a stale selection into a deletion by resolving paths again.
    func deletion(in active: String?, library: Library) -> VaultOperation? {
        guard current(in: active, library: library), let first = notes.first else { return nil }
        if notes.count == 1 { return .delete(path: first.path) }
        return .bulk(paths: notes.map(\.path), action: .delete)
    }

    func current(in active: String?, library: Library) -> Bool {
        guard active == vault, !notes.isEmpty else { return false }
        return notes.allSatisfy { note in
            guard let current = library[note.path] else { return false }
            return current.source.utf8.elementsEqual(note.source.utf8)
        }
    }
}
