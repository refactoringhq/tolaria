import Foundation

/// A display-only overlay. Rows always carry their original source to the
/// editor and write queue. Dropping one intent never restores a stale library.
struct ListProjection {
    struct State {
        let original: Note
        var favorite: Bool
        var organized: Bool
        var archived: Bool
        var removed = false

        init(_ note: Note) {
            original = note
            favorite = note.favorite
            organized = note.organized
            archived = note.archived
        }

        fileprivate mutating func set(_ key: String, enabled: Bool) {
            switch key {
            case "_favorite": favorite = enabled
            case "_organized": organized = enabled
            case "_archived": archived = enabled
            default: break
            }
        }

        fileprivate mutating func apply(_ action: VaultBulkAction) {
            switch action {
            case .organize: organized = true
            case .archive: archived = true
            case .restore: archived = false
            case .delete: removed = true
            }
        }

        private var inInbox: Bool { !organized && !archived && original.type != "Type" }
        private var inAllNotes: Bool { !archived && !original.isAttachment }
        private var inFavorites: Bool { favorite && !archived }

        fileprivate func belongs(in scope: CollectionScope, showingArchived: Bool) -> Bool {
            !removed && matches(scope, showingArchived: showingArchived)
        }

        private func matches(_ scope: CollectionScope, showingArchived: Bool) -> Bool {
            switch scope {
            case .inbox: return inInbox
            case .all: return inAllNotes
            case .favorites: return inFavorites
            case .archive: return archived
            case .folder, .type: return archived == showingArchived
            case .view: return !archived
            case .neighborhood: return true
            }
        }
    }

    private var changes = [String: State]()
    var isEmpty: Bool { changes.isEmpty }

    init(_ edits: [ListEdit], vault: String?, library: Library) {
        for edit in edits where edit.target.current(in: vault, library: library) {
            switch edit {
            case .flag(let flag):
                guard !flag.note.invalidFrontmatter else { continue }
                changes[flag.note.path, default: State(flag.note)].set(flag.key, enabled: flag.enabled)
            case .bulk(let request, let action):
                guard !request.notes.contains(where: \.invalidFrontmatter) else { continue }
                apply(action, to: request)
            case .delete(let request): apply(.delete, to: request)
            case .move, .moveNotes, .reorder: continue
            }
        }
    }

    private mutating func apply(_ action: VaultBulkAction, to target: ListAdmission) {
        for note in target.notes {
            changes[note.path, default: State(note)].apply(action)
        }
    }

    func state(of note: Note) -> State {
        guard let change = changes[note.path], change.original.source.utf8.elementsEqual(note.source.utf8) else {
            return State(note)
        }
        return change
    }

    func visible(_ rows: [Note], in scope: CollectionScope, archived: Bool = false) -> [Note] {
        guard !isEmpty else { return rows }
        return rows.filter { note in
            changes[note.path] == nil || state(of: note).belongs(in: scope, showingArchived: archived)
        }
    }

    func favorites(in library: Library) -> [Note] {
        guard !isEmpty else { return library.favorites }
        return library.notes.filter {
            state(of: $0).belongs(in: .favorites, showingArchived: false)
        }.sorted { $0.favoriteOrder < $1.favoriteOrder }
    }

    func count(in scope: CollectionScope, library: Library) -> Int {
        guard let total = library.sidebarCounts[scope] else {
            if case .type = scope { return library.scopeCounts(scope, pending: self).open }
            return visible(library.members(of: scope), in: scope).count
        }
        guard !isEmpty else { return total }
        // A queue entry addresses a path. Malformed snapshots can include it
        // twice, so preserve the per-row source check in that case.
        if library.hasDuplicatePaths {
            return library.notes.lazy.filter { belongs(self.state(of: $0), in: scope) }.count
        }
        return changes.keys.reduce(total) { $0 + adjustment(for: library[$1], in: scope) }
    }

    private func adjustment(for note: Note?, in scope: CollectionScope) -> Int {
        guard let note else { return 0 }
        let previous = belongs(State(note), in: scope)
        let current = belongs(state(of: note), in: scope)
        guard previous != current else { return 0 }
        return current ? 1 : -1
    }

    private func belongs(_ state: State, in scope: CollectionScope) -> Bool {
        if case .folder(let name) = scope, !state.original.path.hasPrefix(name + "/") { return false }
        return state.belongs(in: scope, showingArchived: false)
    }
}
