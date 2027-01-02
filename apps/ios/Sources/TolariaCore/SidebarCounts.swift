/// Sidebar badges belong to one immutable Library snapshot. Editing the body of
/// a note leaves its folder membership unchanged, so the folder map stays shared.
struct SidebarCounts {
    private var inbox = 0
    private var all = 0
    private var favorites = 0
    private var archive = 0
    private var folders = [String: Int]()

    init(_ notes: [Note]) {
        for note in notes { update(from: nil, to: note) }
    }

    mutating func update(from old: Note?, to new: Note?) {
        inbox += delta(old?.inInbox, new?.inInbox)
        all += delta(old?.inAllNotes, new?.inAllNotes)
        favorites += delta(old?.inFavorites, new?.inFavorites)
        archive += delta(old?.archived, new?.archived)

        // Library replacements always address one path. A move removes the
        // old entry and inserts a new one at its destination.
        let change = delta(old?.archived == false, new?.archived == false)
        guard change != 0, let path = (new ?? old)?.path else { return }
        for separator in path.indices where path[separator] == "/" {
            let folder = String(path[..<separator])
            folders[folder, default: 0] += change
            if folders[folder] == 0 { folders.removeValue(forKey: folder) }
        }
    }

    private func delta(_ previous: Bool?, _ current: Bool?) -> Int {
        (current == true ? 1 : 0) - (previous == true ? 1 : 0)
    }

    subscript(scope: CollectionScope) -> Int? {
        switch scope {
        case .inbox: inbox
        case .all: all
        case .favorites: favorites
        case .archive: archive
        case .folder(let name): folders[name, default: 0]
        default: nil
        }
    }
}
