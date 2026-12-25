import Foundation

struct Library {
    let notes: [Note]
    private let byPath: [String: Note]
    private let names: [String: Set<String>]
    private let searchIndex: [SearchEntry]
    private let inbound: [String: Set<String>]

    init(notes: [Note]) {
        self.notes = notes.sorted(by: Self.newest)
        let paths = Dictionary(notes.map { ($0.path, $0) }, uniquingKeysWith: { first, _ in first })
        byPath = paths
        let entries = notes.map(SearchEntry.init)
        searchIndex = entries
        let index = Self.nameIndex(entries)
        names = index
        inbound = Self.incoming(notes, index: index, paths: paths)
    }

    subscript(path: String) -> Note? { byPath[path] }

    var favorites: [Note] {
        let marked = notes.filter { $0.favorite && !$0.archived }
        return marked.sorted { $0.favoriteOrder < $1.favoriteOrder }
    }

    var types: [String] {
        let types = notes.map { $0.type == "Type" ? $0.title : $0.type }
        return Set(types).filter { !$0.isEmpty }.sorted(by: Self.alphabetical)
    }

    func replacing(_ note: Note) -> Self {
        Self(notes: [note] + notes.filter { $0.path != note.path })
    }

    func removing(_ note: Note) -> Self {
        Self(notes: notes.filter { $0.path != note.path })
    }

    func members(of scope: CollectionScope, archived: Bool = false) -> [Note] {
        switch scope {
        case .inbox:
            return notes.filter(\.inInbox)
        case .all:
            return notes.filter(\.inAllNotes)
        case .archive:
            return notes.filter(\.archived)
        case .type(let name):
            return notes.filter { $0.matches(name, archived: archived) }
        case .folder(let name):
            return notes.filter { $0.inside(name, archived: archived) }
        case .neighborhood(let path):
            return neighborhood(of: byPath[path])
        case .view:
            return []
        }
    }

    func resolve(_ link: String) -> Note? {
        Self.destination(link, index: names, paths: byPath).flatMap { byPath[$0] }
    }

    func backlinks(to note: Note) -> [Note] {
        (inbound[note.path] ?? []).compactMap { byPath[$0] }.sorted(by: Self.newest)
    }

    func quickOpen(_ query: String) -> [Note] {
        let text = query.folded
        guard !text.isEmpty else { return [] }
        let matches = searchIndex.compactMap { $0.match(text) }
        return matches.sorted().prefix(16).compactMap { byPath[$0.path] }
    }

    private func neighborhood(of note: Note?) -> [Note] {
        guard let note else { return [] }
        let path = note.path
        let related = Set(note.links.compactMap { resolve($0)?.path }).union(inbound[path] ?? [])
        let others = notes.filter { candidate in
            candidate.path != path && (related.contains(candidate.path)
                || (note.type == "Type" && candidate.type == note.title))
        }
        return [note] + others
    }

    private static func newest(_ left: Note, _ right: Note) -> Bool {
        if left.modified != right.modified { return left.modified > right.modified }
        return alphabetical(left.path, right.path)
    }

    private static func alphabetical(_ left: String, _ right: String) -> Bool {
        left.localizedStandardCompare(right) == .orderedAscending
    }

    private static func nameIndex(_ entries: [SearchEntry]) -> [String: Set<String>] {
        var names = [String: Set<String>]()
        for entry in entries {
            for name in entry.names { names[name, default: []].insert(entry.path) }
        }
        return names
    }

    private static func incoming(
        _ notes: [Note], index: [String: Set<String>], paths: [String: Note]
    ) -> [String: Set<String>] {
        var result = [String: Set<String>]()
        for note in notes {
            for link in note.links {
                if let path = destination(link, index: index, paths: paths), path != note.path {
                    result[path, default: []].insert(note.path)
                }
            }
        }
        return result
    }

    private static func destination(
        _ link: String, index: [String: Set<String>], paths: [String: Note]
    ) -> String? {
        let target = link.trimmingCharacters(in: CharacterSet(charactersIn: "[]"))
            .prefix { $0 != "|" && $0 != "#" }.trimmingCharacters(in: .whitespaces)
        guard !target.isEmpty else { return nil }
        if let exact = paths[target] ?? paths[target + ".md"] { return exact.path }
        guard let matches = index[target.folded.stem], matches.count == 1 else { return nil }
        return matches.first
    }
}

extension Note {
    var inInbox: Bool { !organized && !archived && type != "Type" }
    var inAllNotes: Bool { !archived && !isAttachment }

    func matches(_ name: String, archived: Bool) -> Bool {
        self.archived == archived && type.folded == name.folded
    }

    func inside(_ name: String, archived: Bool) -> Bool {
        self.archived == archived && path.hasPrefix(name + "/")
    }

    var favoriteOrder: Double { Double(fields["_favorite_index"] ?? "") ?? .infinity }

    var isAttachment: Bool { path.lowercased().split(separator: "/").dropLast().contains("attachments") }
}
