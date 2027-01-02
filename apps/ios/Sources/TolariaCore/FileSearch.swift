import Foundation

/// Snapshot creation runs off the main actor. Preserve this index across
/// ordinary note edits, and replace it whenever the file inventory changes.
struct FileSearch {
    private let files: [String: AssetReference]
    private let index: [SearchEntry]
    private let initial: [AssetReference]

    init(_ paths: [String]) {
        let visible = paths.lazy.filter { !$0.isMarkdownPath }.compactMap(AssetReference.init).filter { !$0.metadata }
        let items = Array(visible)
        files = Dictionary(items.map { ($0.path, $0) }, uniquingKeysWith: { first, _ in first })
        initial = Array(items.prefix(8))
        index = files.values.map { SearchEntry(file: $0) }
    }

    subscript(path: String) -> AssetReference? { files[path] }

    func matches(_ query: QuickOpenQuery) -> [SearchMatch] {
        var results = [SearchMatch]()
        for file in index {
            guard !Task.isCancelled else { return [] }
            if let match = file.match(query) { results.append(match) }
        }
        return results
    }

    var firstFiles: [AssetReference] { initial }
}

extension Library {
    init(notes: [Note], assets: [String]) {
        self.init(notes: notes, files: FileSearch(assets))
    }

    func destinations(_ text: String, recent: SearchRecents,
                      within paths: Set<String>? = nil, archived: Bool = false) -> [NoteLink.Destination] {
        let query = text.folded
        if paths != nil || archived {
            if query.isEmpty {
                return notes.lazy.filter { paths?.contains($0.path) != false && $0.archived == archived }
                    .prefix(16).map(NoteLink.Destination.note)
            }
            return ranked(QuickOpenQuery(query), within: paths, archived: archived).compactMap { match in
                self[match.path].map(NoteLink.Destination.note)
            }
        }
        if !query.isEmpty {
            let term = QuickOpenQuery(query)
            return ranked(term, files: fileSearch.matches(term)).compactMap { destination(at: $0.path) }
        }
        let choices = recent.paths.compactMap(destination)
        if !choices.isEmpty { return choices }
        let current = notes.lazy.filter { !$0.archived }.prefix(8).map(NoteLink.Destination.note)
        return Array((Array(current) + fileSearch.firstFiles.map(NoteLink.Destination.asset)).prefix(8))
    }

    private func destination(at path: String) -> NoteLink.Destination? {
        if let note = self[path], !note.archived { return .note(note) }
        return fileSearch[path].map(NoteLink.Destination.asset)
    }
}

extension NoteLink.Destination {
    var path: String {
        switch self {
        case .note(let note): note.path
        case .asset(let file): file.path
        }
    }

    var title: String {
        switch self {
        case .note(let note): note.title
        case .asset(let file): file.name
        }
    }
}
