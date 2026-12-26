import Foundation

/// A move or rename is for the original note only, including after a retry.
/// The catalog verifies the parent, assets and directory collisions on disk.
struct NoteMove {
    let vault: String
    let note: Note
    let destination: String

    var target: ListAdmission { ListAdmission(vault: vault, notes: [note]) }
    private var operation: VaultOperation { .move(from: note.path, to: destination) }

    func plan(in active: String?, library: Library) throws -> ListEdit.Step {
        guard target.current(in: active, library: library),
              note.path.isMarkdownPath, destination.isMarkdownPath else { throw FlagEdit.Changed() }
        let stem = destination.stem.lowercased()
        let collision = library.notes.contains { $0.path != note.path && $0.path.stem.lowercased() == stem }
        guard !collision else { throw FlagEdit.Changed() }
        return .submit(operation)
    }

    func recovered(_ change: VaultChange, library: Library) throws -> ListEdit.Step {
        guard change.moved == [note.path: destination], library[note.path] == nil,
              let latest = library[destination] else { throw FlagEdit.Changed() }
        // A relocation can rewrite relative links inside the moved note.
        let expected = change.relocatedContent ?? Data(note.source.utf8)
        guard latest.source.utf8.elementsEqual(expected) else { throw FlagEdit.Changed() }
        return .finished(VaultFeedback(operation, result: change))
    }
}
