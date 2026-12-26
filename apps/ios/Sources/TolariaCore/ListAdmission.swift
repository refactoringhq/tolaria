import Foundation

/// A pending gesture is tied to the exact rows the user acted on. Changes to
/// other notes are irrelevant. A reused path alone is never permission to edit.
struct ListAdmission {
    let vault: String
    let notes: [Note]

    func current(in active: String?, library: Library) -> Bool {
        guard active == vault, !notes.isEmpty else { return false }
        return notes.allSatisfy { note in
            guard let current = library[note.path] else { return false }
            return current.source.utf8.elementsEqual(note.source.utf8)
        }
    }
}
