import Foundation

/// A display-only list. Nothing from this cache is a draft, a write target or a file URL.
struct StartupPreview: Codable {
    enum Request: Equatable {
        case create
        case open(String)
        case missing
    }

    struct Item: Codable, Identifiable {
        let path: String
        let title: String
        let modified: Date
        let inbox: Bool
        let all: Bool
        let archived: Bool
        var id: String { path }

        init(_ note: Note) {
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
        notes = library.notes.prefix(10_000).map(Item.init)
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
