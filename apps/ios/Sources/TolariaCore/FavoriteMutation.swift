import Foundation

enum FavoriteMutation: Sendable {
    case set(String, Bool)
    case move(String, Int)

    func revisions(_ catalog: VaultOperationCatalog) throws -> [VaultRevision] {
        let notes = catalog.files.keys.compactMap(catalog.note)
        let favorites = Library(notes: notes).favorites
        switch self {
        case .set(let path, let desired):
            guard let note = catalog.note(path) else { throw WorkspaceFileError.externalChange }
            if note.favorite == desired { return [] }
            return [try toggling(note, desired: desired, favorites: favorites)]
        case .move(let path, let offset):
            return try reorder(path, by: offset, in: favorites)
        }
    }

    private func toggling(_ note: Note, desired: Bool, favorites: [Note]) throws -> VaultRevision {
        let last = favorites.compactMap { Int($0.fields["_favorite_index"] ?? "") }.max() ?? -1
        guard last < Int.max else { throw WorkspaceFileError.invalidPath }
        let source = try note.setting("_favorite", to: desired ? "true" : nil)
        let intermediate = Note(path: note.path, source: source, modified: note.modified)
        let result = try intermediate.setting("_favorite_index", to: desired ? String(last + 1) : nil)
        return VaultRevision(note: note, content: result, path: note.path)
    }

    private func reorder(_ path: String, by offset: Int, in favorites: [Note]) throws -> [VaultRevision] {
        guard [-1, 1].contains(offset), let current = favorites.firstIndex(where: { $0.path == path }),
              favorites.indices.contains(current + offset) else { throw WorkspaceFileError.invalidPath }
        var sorted = favorites
        sorted.swapAt(current, current + offset)
        return try sorted.enumerated().compactMap { index, note in
            if note.favoriteOrder == Double(index) { return nil }
            let updated = try note.setting("_favorite_index", to: String(index))
            return VaultRevision(note: note, content: updated, path: note.path)
        }
    }
}
