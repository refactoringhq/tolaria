import Foundation

struct Library {
    private(set) var notes: [Note]
    private(set) var sidebarCounts: SidebarCounts
    private(set) var favorites: [Note]
    private(set) var types: [String]
    var hasDuplicatePaths: Bool { byPath.count != notes.count }
    private(set) var suggestionRevision = UUID()
    private var byPath: [String: LibraryEntry]
    private var names: [String: Set<String>]
    private var searchIndex: [LibraryEntry]
    private var inbound: LibraryReferences
    let fileSearch: FileSearch

    init(notes: [Note], files: FileSearch = FileSearch([])) {
        fileSearch = files
        let sorted = notes.sorted(by: Self.newest)
        self.notes = sorted
        sidebarCounts = SidebarCounts(notes)
        favorites = Self.computeFavorites(sorted)
        types = Self.computeTypes(sorted)
        let entries = notes.map(LibraryEntry.init)
        byPath = Dictionary(entries.map { ($0.note.path, $0) }, uniquingKeysWith: { first, _ in first })
        searchIndex = entries
        names = Self.nameIndex(entries)
        inbound = LibraryReferences(notes)
    }

    subscript(path: String) -> Note? { byPath[path]?.note }

    private static func computeFavorites(_ notes: [Note]) -> [Note] {
        notes.filter(\.inFavorites).sorted { $0.favoriteOrder < $1.favoriteOrder }
    }

    private static func computeTypes(_ notes: [Note]) -> [String] {
        let names = notes.map { $0.type == "Type" ? $0.title : $0.type }
        return Set(names).filter { !$0.isEmpty }.sorted(by: Self.alphabetical)
    }

    func replacing(_ note: Note) -> Self {
        changing(note, to: note)
    }

    func removing(_ note: Note) -> Self {
        changing(note, to: nil)
    }

    func members(of scope: CollectionScope, archived: Bool = false) -> [Note] {
        switch scope {
        case .inbox, .all, .favorites, .archive:
            return primaryRows(scope)
        case .type(let name):
            return notes.filter { $0.matches(name, archived: archived) }
        case .folder(let name):
            return notes.filter { $0.inside(name, archived: archived) }
        case .neighborhood(let path):
            return neighborhood(of: self[path])
        case .view:
            return []
        }
    }

    private func primaryRows(_ scope: CollectionScope) -> [Note] {
        switch scope {
        case .inbox: notes.filter(\.inInbox)
        case .all: notes.filter(\.inAllNotes)
        case .favorites: favorites
        case .archive: notes.filter(\.archived)
        default: []
        }
    }

    func resolve(_ link: String) -> Note? {
        LibraryTarget(link).flatMap(destination)?.note
    }

    func referenceCandidates(_ link: String) -> [Note] {
        guard let target = LibraryTarget(link) else { return [] }
        if let match = destination(target) { return [match.note] }
        return names[target.key]?.sorted().compactMap { self[$0] } ?? []
    }

    func backlinks(to note: Note) -> [Note] {
        sources(to: note).compactMap { self[$0] }.sorted(by: Self.newest)
    }

    func quickOpen(_ query: String) -> [Note] {
        let text = query.folded
        guard !text.isEmpty else { return [] }
        return ranked(QuickOpenQuery(text)).compactMap { self[$0.path] }
    }

    func ranked(_ query: QuickOpenQuery, files: [SearchMatch] = [],
                within paths: Set<String>? = nil, archived: Bool = false) -> ArraySlice<SearchMatch> {
        guard var matches = QuickFindRanking(files: files) else { return [] }
        for entry in searchIndex {
            guard !Task.isCancelled else { return [] }
            guard entry.note.archived == archived, paths?.contains(entry.note.path) != false,
                  let match = entry.search.match(query) else { continue }
            matches.insert(match)
        }
        return matches.top
    }

    private func neighborhood(of note: Note?) -> [Note] {
        guard let note else { return [] }
        return neighborhood(for: note).notes
    }

    private static func newest(_ left: Note, _ right: Note) -> Bool {
        if left.modified != right.modified { return left.modified > right.modified }
        return alphabetical(left.path, right.path)
    }

    private static func alphabetical(_ left: String, _ right: String) -> Bool {
        left.localizedStandardCompare(right) == .orderedAscending
    }

    private func sources(to note: Note) -> Set<String> {
        let path = note.path
        guard let entry = byPath[path] else { return [] }
        let entries = byPath.count == notes.count ? [entry] : searchIndex.filter { $0.note.path == path }
        return inbound.paths(to: entries, resolve: destination)
    }

    private func destination(_ target: LibraryTarget) -> LibraryEntry? {
        if let paths = target.relativePaths { return paths.lazy.compactMap { byPath[$0] }.first }
        if let exact = byPath[target.raw] ?? byPath[target.raw + ".md"] ?? byPath[target.raw + ".markdown"] {
            return exact
        }
        guard let matches = names[target.key], matches.count == 1, let path = matches.first else { return nil }
        return byPath[path]
    }

    private static func nameIndex(_ entries: [LibraryEntry]) -> [String: Set<String>] {
        var names = [String: Set<String>]()
        for entry in entries {
            for name in entry.search.names { names[name, default: []].insert(entry.note.path) }
        }
        return names
    }

    private func changing(_ source: Note, to replacement: Note?) -> Self {
        let path = source.path
        // Preserve first-match behavior for malformed snapshots containing duplicate paths.
        guard !hasDuplicatePaths else {
            return Self(notes: [replacement].compactMap { $0 } + notes.filter { $0.path != path })
        }
        let change = LibraryChange(source: source, before: byPath[path], after: replacement.map(LibraryEntry.init))
        var next = self
        if MarkdownCatalog.Source(change.before?.note) != MarkdownCatalog.Source(replacement) {
            next.suggestionRevision = UUID()
        }
        next.byPath[path] = change.after
        next.sidebarCounts.update(from: change.before?.note, to: replacement)
        next.updateOrder(change)
        next.updateCaches(from: change.before?.note, to: replacement)
        next.updateNames(change)
        next.inbound.update(change)
        return next
    }

    private mutating func updateCaches(from previous: Note?, to current: Note?) {
        if previous?.favorite == true || current?.favorite == true {
            favorites = Self.computeFavorites(notes)
        }
        let previousType = previous.map { $0.type == "Type" ? $0.title : $0.type }
        let currentType = current.map { $0.type == "Type" ? $0.title : $0.type }
        if previousType != currentType {
            types = Self.computeTypes(notes)
        }
    }

    private mutating func updateNames(_ change: LibraryChange) {
        let path = change.source.path
        let previous = change.before?.search.names ?? []
        let current = change.after?.search.names ?? []
        guard previous != current else { return }
        let old = Set(previous)
        let new = Set(current)
        for key in old.subtracting(new) {
            names[key]?.remove(path)
            if names[key]?.isEmpty == true { names[key] = nil }
        }
        for key in new.subtracting(old) { names[key, default: []].insert(path) }
    }

    private mutating func updateOrder(_ change: LibraryChange) {
        let path = change.source.path
        if let old = notes.firstIndex(where: { $0.path == path }) { notes.remove(at: old) }
        updateSearchIndex(path: path, entry: change.after)
        guard let entry = change.after else { return }
        let position = insertionIndex(for: entry.note)
        notes.insert(entry.note, at: position)
    }

    private mutating func updateSearchIndex(path: String, entry: LibraryEntry?) {
        if let old = searchIndex.firstIndex(where: { $0.note.path == path }) {
            if let entry {
                searchIndex[old] = entry
            } else {
                searchIndex.swapAt(old, searchIndex.count - 1)
                searchIndex.removeLast()
            }
        } else if let entry {
            searchIndex.append(entry)
        }
    }

    private func insertionIndex(for note: Note) -> Int {
        var lower = notes.startIndex
        var upper = notes.endIndex
        while lower < upper {
            let middle = lower + (upper - lower) / 2
            if Self.newest(notes[middle], note) {
                lower = middle + 1
            } else {
                upper = middle
            }
        }
        return lower
    }
}

extension Note {
    var inInbox: Bool { !organized && !archived && type != "Type" }
    var inAllNotes: Bool { !archived && !isAttachment }
    var inFavorites: Bool { favorite && !archived }

    func matches(_ name: String, archived: Bool) -> Bool {
        self.archived == archived && type.folded == name.folded
    }

    func inside(_ name: String, archived: Bool) -> Bool {
        self.archived == archived && path.hasPrefix(name + "/")
    }

    var favoriteOrder: Double {
        guard let item = property("_favorite_index"), item.plain, !item.isList,
              let raw = item.text, raw.range(of: #"^-?[0-9]+(?:\.[0-9]+)?\z"#, options: .regularExpression) != nil,
              let value = Double(raw), value.isFinite else { return .infinity }
        return value
    }
}

private struct LibraryChange {
    let source: Note
    let before: LibraryEntry?
    let after: LibraryEntry?
}

/// Immutable records keep both the original snapshot and the next one safe to read.
private final class LibraryEntry: Sendable {
    let note: Note
    let search: SearchEntry

    init(_ note: Note) {
        self.note = note
        search = SearchEntry(note)
    }
}

private struct LibraryTarget: Hashable {
    let raw: String
    let key: String

    let relativePaths: [String]?

    var indexKeys: [String] {
        relativePaths?.map { $0.folded.stem } ?? [key]
    }

    init?(_ link: String, from source: String? = nil) {
        let target = link.trimmingCharacters(in: CharacterSet(charactersIn: "[]"))
            .prefix { $0 != "|" && $0 != "#" }.trimmingCharacters(in: .whitespaces)
        guard !target.isEmpty else { return nil }
        raw = target
        key = target.folded.stem
        relativePaths = source.flatMap { target.relativeNotePaths(from: $0) }
    }
}

/// Keep unresolved spellings. A new exact path can shadow an alias, and removing
/// an ambiguous name can restore backlinks without reading the referring notes.
private struct LibraryReferences {
    private var sources = [String: [LibraryTarget: Set<String>]]()

    init(_ notes: [Note]) {
        for note in notes {
            for link in note.links {
                if let target = LibraryTarget(link, from: note.path) { add(note, to: target) }
            }
        }
    }

    mutating func update(_ change: LibraryChange) {
        let previous = change.before?.note.links ?? []
        let current = change.after?.note.links ?? []
        guard previous != current else { return }
        let old = Set(previous.compactMap { LibraryTarget($0, from: change.source.path) })
        let new = Set(current.compactMap { LibraryTarget($0, from: change.source.path) })
        for target in old.subtracting(new) { remove(change.source, from: target) }
        for target in new.subtracting(old) { add(change.source, to: target) }
    }

    func paths(to entries: [LibraryEntry], resolve: (LibraryTarget) -> LibraryEntry?) -> Set<String> {
        guard let path = entries.first?.note.path else { return [] }
        var keys = Set(entries.flatMap { $0.search.names })
        keys.insert(path.folded.stem)
        keys.insert(path.stem.folded.stem)
        var result = Set<String>()
        for key in keys {
            guard let spellings = sources[key] else { continue }
            for (target, paths) in spellings where resolve(target)?.note.path == path { result.formUnion(paths) }
        }
        result.remove(path)
        return result
    }

    private mutating func add(_ source: Note, to target: LibraryTarget) {
        for key in target.indexKeys {
            sources[key, default: [:]][target, default: []].insert(source.path)
        }
    }

    private mutating func remove(_ source: Note, from target: LibraryTarget) {
        for key in target.indexKeys {
            sources[key]?[target]?.remove(source.path)
            if sources[key, default: [:]][target, default: []].isEmpty {
                sources[key, default: [:]].removeValue(forKey: target)
            }
            if sources[key, default: [:]].isEmpty { sources.removeValue(forKey: key) }
        }
    }
}
