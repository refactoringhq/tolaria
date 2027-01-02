import Foundation

enum QuickOpenScope: Hashable {
    case all, collection, archive
}

enum QuickOpenFilter: Hashable {
    case type(String)
    case folder(String)
    case favorite

    fileprivate func matches(_ note: Note) -> Bool {
        switch self {
        case .type(let name): return note.type == name
        case .folder(let name): return note.searchFolder == name
        case .favorite: return note.favorite
        }
    }
}

private extension Note {
    var searchFolder: String { (path as NSString).deletingLastPathComponent }
}

/// Build once per scope or filter change. Query edits reuse the existing search index.
struct QuickOpenOptions {
    private(set) var choices: [QuickOpenFilter]
    private(set) var paths: Set<String> = []

    init(notes: [Note], filters: [QuickOpenFilter], collectPaths: Bool = true, archived: Bool = false) {
        choices = filters
        var seen = Set(filters)
        var favorite = false
        for note in notes where note.archived == archived && filters.allSatisfy({ $0.matches(note) }) {
            if collectPaths { paths.insert(note.path) }
            guard note.type != "Type" else { continue }
            favorite = favorite || note.favorite
            let additions = Self.facets(of: note).filter { seen.insert($0).inserted }
            choices.append(contentsOf: additions)
        }
        if favorite && !seen.contains(.favorite) {
            choices.insert(.favorite, at: min(filters.count + 2, choices.count))
        }
    }

    private static func facets(of note: Note) -> [QuickOpenFilter] {
        var facets: [QuickOpenFilter] = []
        if !note.type.isEmpty { facets.append(.type(note.type)) }
        let folder = note.searchFolder
        if !folder.isEmpty { facets.append(.folder(folder)) }
        return facets
    }
}
