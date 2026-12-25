import Foundation

extension String {
    var folded: String {
        trimmingCharacters(in: .whitespacesAndNewlines)
            .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "en_US_POSIX"))
    }

    var stem: String { lowercased().hasSuffix(".md") ? String(dropLast(3)) : self }

    var slug: String {
        folded.split { !$0.isLetter && !$0.isNumber }.joined(separator: "-")
    }
}

struct SearchMatch: Comparable {
    let path: String
    let rank: Int

    static func < (lhs: Self, rhs: Self) -> Bool {
        if lhs.rank != rhs.rank { return lhs.rank < rhs.rank }
        return lhs.path.localizedStandardCompare(rhs.path) == .orderedAscending
    }
}

struct SearchEntry {
    let path: String
    let names: [String]
    private let title: String
    private let context: String

    init(_ note: Note) {
        path = note.path
        title = note.title.folded
        let filename = (path as NSString).lastPathComponent.stem
        names = ([note.title, filename, path.stem, note.title.slug] + note.aliases).map(\.folded)
        context = ([note.snippet, note.type, note.status] + note.tags).joined(separator: " ").folded
    }

    func match(_ query: String) -> SearchMatch? {
        guard let rank = rank(query.stem) else { return nil }
        return SearchMatch(path: path, rank: rank)
    }

    private func rank(_ query: String) -> Int? {
        guard !query.isEmpty else { return nil }
        if title == query { return 0 }
        if names.contains(query) { return 1 }
        if names.contains(where: { $0.hasPrefix(query) }) { return 2 }
        if names.contains(where: { $0.contains(query) }) { return 3 }
        if let distance = names.compactMap({ distance(query, in: $0) }).min() { return 4 + min(distance, 100) }
        return context.contains(query) ? 105 : nil
    }

    private func distance(_ query: String, in name: String) -> Int? {
        var rest = name[...]
        for character in query {
            guard let index = rest.firstIndex(of: character) else { return nil }
            rest = rest[index...].dropFirst()
        }
        return name.count - query.count
    }
}

struct SearchRecents {
    private(set) var queries = [String]()
    private(set) var paths = [String]()

    mutating func remember(query: String, path: String) {
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmed.isEmpty {
            queries = [trimmed] + queries.filter { $0.folded != trimmed.folded }.prefix(4)
        }
        paths = [path] + paths.filter { $0 != path }.prefix(7)
    }
}
