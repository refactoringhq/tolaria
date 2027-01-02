import Foundation

enum FavoriteMutation: Sendable {
    case set(String, Bool)
    case selection([Note], Bool)
    case move(String, Int)

    func revisions(_ catalog: VaultOperationCatalog) throws -> [VaultRevision] {
        let notes = catalog.files.keys.compactMap(catalog.note)
        switch self {
        case .set(let path, let desired):
            guard let note = catalog.note(path) else { throw WorkspaceFileError.externalChange }
            if note.favorite == desired { return [] }
            return [try Self.toggling(note, desired: desired, notes: notes)]
        case .selection(let targets, let desired):
            return try Self.selecting(targets, desired: desired, from: notes)
        case .move(let path, let offset):
            return try Self.reorder(path, by: offset, in: Library(notes: notes).favorites)
                .filter { $0.before != $0.after }
        }
    }

    static func toggling(_ note: Note, desired: Bool, notes: [Note]) throws -> VaultRevision {
        var highest = highestIndex(in: notes)
        return try revision(note, desired: desired, highest: &highest)
    }

    /// Build a single journal entry. Existing stars retain their indices and new
    /// ones follow the list's order, even when archived notes hold higher indices.
    static func selecting(_ targets: [Note], desired: Bool, from notes: [Note]) throws -> [VaultRevision] {
        let catalog = Dictionary(grouping: notes) { $0.path.lowercased() }
        var seen = Set<String>()
        var highest = highestIndex(in: notes)
        return try targets.compactMap { target in
            let key = target.path.lowercased()
            guard seen.insert(key).inserted, let matches = catalog[key], matches.count == 1,
                  let note = matches.first, note.path.utf8.elementsEqual(target.path.utf8),
                  note.source.utf8.elementsEqual(target.source.utf8) else { throw WorkspaceFileError.externalChange }
            guard !note.invalidFrontmatter else { throw NotePropertyError.invalidHeader }
            guard note.favorite != desired else { return nil }
            return try revision(note, desired: desired, highest: &highest)
        }
    }

    private static func revision(_ note: Note, desired: Bool, highest: inout Double) throws -> VaultRevision {
        let source = try note.setting("_favorite", to: desired ? "true" : nil, kind: .boolean)
        let intermediate = Note(path: note.path, source: source, modified: note.modified)
        let order = desired ? try nextIndex(after: &highest) : nil
        let result = try intermediate.setting("_favorite_index", to: order, kind: .number)
        return VaultRevision(note: note, content: result, path: note.path)
    }

    private static func highestIndex(in notes: [Note]) -> Double {
        let indices = notes.lazy.filter(\.favorite).map(\.favoriteOrder).filter(\.isFinite)
        return max(0, indices.max() ?? 0)
    }

    private static func nextIndex(after highest: inout Double) throws -> String {
        let next = highest + 1
        guard next > highest else { throw WorkspaceFileError.invalidPath }
        highest = next
        if let integer = Int(exactly: next) { return String(integer) }
        return String(next)
    }

    static func reorder(_ path: String, by offset: Int, in favorites: [Note]) throws -> [VaultRevision] {
        guard [-1, 1].contains(offset) else { throw WorkspaceFileError.invalidPath }
        guard let current = favorites.firstIndex(where: { $0.path == path }),
              favorites.indices.contains(current + offset) else { return [] }
        var sorted = favorites
        sorted.swapAt(current, current + offset)
        // Prepared moves also validate unchanged members before publication.
        return try sorted.enumerated().map { index, note in
            let updated = note.favoriteOrder == Double(index)
                ? note.source : try note.setting("_favorite_index", to: String(index), kind: .number)
            return VaultRevision(note: note, content: updated, path: note.path)
        }
    }
}
