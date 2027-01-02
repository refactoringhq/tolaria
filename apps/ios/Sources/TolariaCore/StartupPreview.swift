import Foundation

/// A display-only list. Nothing from this cache is a draft, a write target or a file URL.
struct StartupPreview: Codable {
    enum Request: Equatable {
        case create
        case search
        case open(String)
        case missing
        case destinationChanged
    }

    struct Badge: Codable {
        let type: String
        let favorite: Bool
        let symbol: String?
        let color: String?
        let custom: String?

        init(note: Note, canonical: String, definition: TypeDefinition?) {
            type = canonical.count <= 80 ? canonical : ""
            favorite = note.favorite
            symbol = Self.local(definition?.icon)
            color = Self.local(definition?.color)
            custom = Self.local(note.noteIcon)
        }

        // Remote picture addresses and paths have no place in the startup list.
        fileprivate static func local(_ value: String?) -> String? {
            guard let value, value.utf8.count <= 80 else { return nil }
            return value.rangeOfCharacter(from: CharacterSet(charactersIn: ":/\\\n")) == nil ? value : nil
        }
    }

    struct Item: Codable, Identifiable {
        let path: String
        let title: String
        let modified: Date
        let inbox: Bool
        let all: Bool
        let archived: Bool
        let badge: Badge?
        var order: Int?
        var favoriteRank: Int?
        var id: String { path }

        func belongs(to scope: CollectionScope) -> Bool {
            switch scope {
            case .folder(let name): path.hasPrefix(name + "/")
            case .type(let name): badge?.type == name
            case .favorites: badge?.favorite == true
            default: false
            }
        }

        init(_ note: Note, canonical: String, definition: TypeDefinition?) {
            badge = Badge(note: note, canonical: canonical, definition: definition)
            path = note.path
            title = String(note.title.prefix(250))
            modified = note.modified
            inbox = note.inInbox
            all = note.inAllNotes
            archived = note.archived
        }
    }

    /// Display names and order only. Type templates, note content and pending actions stay out of the cache.
    struct Category: Codable {
        let name: String
        let label: String
        let symbol: String?
        let definitionPath: String?
    }

    struct Navigation: Codable {
        let folders: [String]
        let types: [Category]

        init(folders: [String], catalog: TypeCollection) {
            self.folders = Array(folders.prefix(10_000))
            types = catalog.visible.compactMap { section in
                guard section.name.count <= 80 else { return nil }
                let symbol = Badge.local(section.definition?.icon)
                return Category(name: section.name, label: String(section.label.prefix(80)), symbol: symbol,
                                definitionPath: section.definition?.note.path)
            }
        }
    }

    private struct Totals: Codable {
        let inbox: Int?
        let all: Int?
        let favorites: Int?
        let archive: Int?

        init(_ counts: SidebarCounts) {
            inbox = counts[.inbox]
            all = counts[.all]
            favorites = counts[.favorites]
            archive = counts[.archive]
        }
    }

    private enum CodingKeys: String, CodingKey {
        case id, folder, notes, navigation, totals
    }

    let navigation: Navigation?

    private let id: String
    private let folder: String
    private let notes: [Item]
    private let totals: Totals?
    var request: Request?
    var scope = CollectionScope.all

    init(vault: Vault, library: Library, folders: [String] = []) {
        id = vault.id
        folder = Self.key(vault)
        let types = library.notes.filter { $0.type == "Type" }.compactMap(TypeDefinition.init)
        let definitions = Dictionary(types.map { ($0.name.folded, $0) }, uniquingKeysWith: { first, _ in first })
        let catalog = TypeCollection(names: library.types, definitions: Array(definitions.values))
        navigation = Navigation(folders: folders, catalog: catalog)
        let visible = Self.visibleNotes(library.notes, favorites: library.favorites)
        totals = visible.count < library.notes.count ? Totals(library.sidebarCounts) : nil
        let ranks = Self.ranks(for: visible, catalog: catalog)
        let favoriteRanks = Dictionary(library.favorites.enumerated().map { ($1.path, $0) },
                                       uniquingKeysWith: { first, _ in first })
        notes = visible.map { note in
            let name = catalog.canonical(note.type)
            var item = Item(note, canonical: name, definition: definitions[name.folded])
            item.order = ranks[note.path]
            item.favoriteRank = favoriteRanks[note.path]
            return item
        }
        resetScope()
    }

    // A large recent archive can otherwise hide every Inbox row until the
    // live index arrives. Reserve one window per primary list in library order.
    private static func visibleNotes(_ notes: [Note], favorites: [Note]) -> ArraySlice<Note> {
        let limit = 10_000
        guard notes.count > limit else { return notes[...] }
        let window = LibraryWindow().limit
        let indices = notes.indices
        var selected = IndexSet(indices.lazy.filter { notes[$0].inInbox }.prefix(window))
        selected.formUnion(IndexSet(indices.lazy.filter { notes[$0].inAllNotes }.prefix(window)))
        selected.formUnion(IndexSet(indices.lazy.filter { notes[$0].archived }.prefix(window)))
        let starred = Set(favorites.prefix(window).map(\.path))
        if !starred.isEmpty {
            selected.formUnion(IndexSet(indices.lazy.filter { starred.contains(notes[$0].path) }.prefix(window)))
        }
        let recent = indices.lazy.filter { !selected.contains($0) }.prefix(limit - selected.count)
        return selected.union(IndexSet(recent)).map { notes[$0] }[...]
    }

    func primaryCount(in scope: CollectionScope) -> Int? {
        switch scope {
        case .inbox: totals?.inbox
        case .all: totals?.all
        case .favorites: totals?.favorites
        case .archive: totals?.archive
        default: nil
        }
    }

    // Cache relative order only. The property used for sorting can be private.
    private static func ranks(for notes: ArraySlice<Note>, catalog: TypeCollection) -> [String: Int] {
        let custom = catalog.visible.filter { $0.definition?.sort?.isEmpty == false }
        guard !custom.isEmpty else { return [:] }
        let groups = Dictionary(grouping: notes) { catalog.canonical($0.type) }
        var result = [String: Int]()
        for section in custom {
            guard let sort = section.definition?.sort, let group = groups[section.name] else { continue }
            for (index, note) in ViewSort(sort).ordered(group).enumerated() { result[note.path] = index }
        }
        return result
    }

    private static func key(_ vault: Vault) -> String {
        vault.root.pathComponents.suffix(2).joined(separator: "/")
    }

    mutating func resetScope() {
        scope = notes.contains(where: \.inbox) ? .inbox : .all
    }

    func rows(in filter: CollectionScope, archived: Bool = false) -> [Item] {
        switch filter {
        case .archive: notes.filter(\.archived)
        case .inbox: notes.filter(\.inbox)
        case .all: notes.filter(\.all)
        case .favorites:
            notes.filter { !$0.archived && $0.belongs(to: filter) }
                .sorted { ($0.favoriteRank ?? .max) < ($1.favoriteRank ?? .max) }
        case .type:
            orderedRows(in: filter, archived: archived)
        default: notes.filter { $0.archived == archived && $0.belongs(to: filter) }
        }
    }

    private func orderedRows(in scope: CollectionScope, archived: Bool) -> [Item] {
        let rows = notes.filter { $0.archived == archived && $0.belongs(to: scope) }
        guard rows.first?.order != nil else { return rows }
        return rows.sorted { ($0.order ?? .max) < ($1.order ?? .max) }
    }

    func counts(in scope: CollectionScope) -> ScopeCounts {
        notes.reduce(into: ScopeCounts()) { result, item in
            guard item.belongs(to: scope) else { return }
            if item.archived { result.archived += 1 } else { result.open += 1 }
        }
    }

    /// Check exact identities in the live catalog before restoring a collection or queuing creation there.
    static func canResume(_ scope: CollectionScope, folders: [String],
                          types: @autoclosure () -> TypeCollection) -> Bool {
        switch scope {
        case .folder(let name): folders.contains(name)
        case .type(let name): types().visible.contains { $0.name == name }
        case .all, .inbox, .favorites, .archive: true
        default: false
        }
    }

    func matches(_ vault: Vault) -> Bool {
        id == vault.id && folder == Self.key(vault)
    }

    mutating func enqueue(_ action: Request) {
        guard request == nil else { return }
        request = action
    }

    mutating func consume(for vault: Vault, fresh: Library) -> Request? {
        defer { request = nil }
        guard matches(vault) else { return nil }
        if case .open(let path) = request, fresh[path] == nil { return .missing }
        if request == .create, case .type(let name) = scope, !matchesCreationTarget(name, in: fresh) {
            return .destinationChanged
        }
        return request
    }

    // A rename can leave an inferred type of the old name even though the file
    // with that name now supplies a different template to NoteFactory.
    private func matchesCreationTarget(_ name: String, in fresh: Library) -> Bool {
        guard let cached = navigation?.types.first(where: { $0.name == name }) else { return false }
        let requested = TypeName(name)
        do {
            let definition = try TypeDefinition.lookup(requested, in: fresh.notes)
            return (definition?.name ?? requested.instanceName) == name &&
                definition?.note.path == cached.definitionPath
        } catch {
            return false
        }
    }
}

struct StartupCache {
    let home: URL
    var url: URL {
        home.appendingPathComponent("Library/Caches/Tolaria/last-vault-v1.json")
    }

    func read(_ vault: Vault) -> StartupPreview? {
        guard let data = try? Data(contentsOf: url, options: .mappedIfSafe), data.count <= 8_388_608,
              var preview = try? JSONDecoder().decode(StartupPreview.self, from: data),
              preview.matches(vault) else { return nil }
        preview.resetScope()
        return preview
    }

    func save(_ preview: StartupPreview) throws {
        let folder = url.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let data = try JSONEncoder().encode(preview)
        #if os(iOS)
        try data.write(to: url, options: [.atomic, .completeFileProtection])
        #else
        try data.write(to: url, options: .atomic)
        #endif
    }
}
