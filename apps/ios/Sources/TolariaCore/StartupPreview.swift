import Foundation

/// A display-only list. Nothing from this cache is a draft, a write target or a file URL.
struct StartupPreview: Codable {
    enum Request: Equatable {
        case create
        case search
        case open(String)
        case missing
    }

    struct Badge: Codable {
        let type: String
        let favorite: Bool
        let symbol: String?
        let color: String?
        let custom: String?

        init(note: Note, definition: TypeDefinition?) {
            type = String(note.type.prefix(80))
            favorite = note.favorite
            symbol = Self.local(definition?.icon)
            color = Self.local(definition?.color)
            custom = Self.local(note.noteIcon)
        }

        // Remote picture addresses and paths have no place in the startup list.
        private static func local(_ value: String?) -> String? {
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
        var id: String { path }

        init(_ note: Note, definition: TypeDefinition?) {
            badge = Badge(note: note, definition: definition)
            path = note.path
            title = String(note.title.prefix(250))
            modified = note.modified
            inbox = note.inInbox
            all = note.inAllNotes
            archived = note.archived
        }
    }

    private enum CodingKeys: String, CodingKey {
        case id, folder, notes
    }

    private let id: String
    private let folder: String
    private let notes: [Item]
    var request: Request?
    var scope = CollectionScope.all

    init(vault: Vault, library: Library) {
        id = vault.id
        folder = Self.key(vault)
        let types = library.notes.filter { $0.type == "Type" }.compactMap(TypeDefinition.init)
        let definitions = Dictionary(types.map { ($0.name.folded, $0) }, uniquingKeysWith: { first, _ in first })
        notes = library.notes.prefix(10_000).map { Item($0, definition: definitions[$0.type.folded]) }
        resetScope()
    }

    private static func key(_ vault: Vault) -> String {
        vault.root.pathComponents.suffix(2).joined(separator: "/")
    }

    mutating func resetScope() {
        scope = notes.contains(where: \.inbox) ? .inbox : .all
    }

    func rows(in filter: CollectionScope) -> [Item] {
        switch filter {
        case .archive: notes.filter(\.archived)
        case .inbox: notes.filter(\.inbox)
        default: notes.filter(\.all)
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
        return request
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
