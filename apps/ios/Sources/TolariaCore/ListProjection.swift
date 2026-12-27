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

        fileprivate func belongs(in scope: CollectionScope, showingArchived: Bool) -> Bool {
            guard !removed else { return false }
            switch scope {
            case .inbox: return inInbox
            case .all: return inAllNotes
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
            case .move, .reorder: continue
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
            let item = state(of: $0)
            return item.favorite && !item.archived && !item.removed
        }.sorted { $0.favoriteOrder < $1.favoriteOrder }
    }

    func count(in scope: CollectionScope, library: Library) -> Int {
        guard !isEmpty else { return library.members(of: scope).count }
        if case .folder(let name) = scope {
            return library.notes.lazy.filter { note in
                note.path.hasPrefix(name + "/") && state(of: note).belongs(in: scope, showingArchived: false)
            }.count
        }
        return library.notes.lazy.filter { state(of: $0).belongs(in: scope, showingArchived: false) }.count
    }
}
