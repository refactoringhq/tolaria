import Foundation

enum FavoriteMutation: Sendable {
    case set(String, Bool)
    case move(String, Int)

    func revisions(_ catalog: VaultOperationCatalog) throws -> [VaultRevision] {
        let notes = catalog.files.keys.compactMap(catalog.note)
        switch self {
        case .set(let path, let desired):
            guard let note = catalog.note(path) else { throw WorkspaceFileError.externalChange }
            if note.favorite == desired { return [] }
            return [try Self.toggling(note, desired: desired, notes: notes)]
        case .move(let path, let offset):
            return try Self.reorder(path, by: offset, in: Library(notes: notes).favorites)
                .filter { $0.before != $0.after }
        }
    }

    static func toggling(_ note: Note, desired: Bool, notes: [Note]) throws -> VaultRevision {
        let source = try note.setting("_favorite", to: desired ? "true" : nil, kind: .boolean)
        let intermediate = Note(path: note.path, source: source, modified: note.modified)
        let order = desired ? try nextIndex(in: notes) : nil
        let result = try intermediate.setting("_favorite_index", to: order, kind: .number)
        return VaultRevision(note: note, content: result, path: note.path)
    }

    private static func nextIndex(in notes: [Note]) throws -> String {
        let indices = notes.lazy.filter(\.favorite).map(\.favoriteOrder).filter(\.isFinite)
        let highest = max(0, indices.max() ?? 0)
        let next = highest + 1
        guard next > highest else { throw WorkspaceFileError.invalidPath }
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
