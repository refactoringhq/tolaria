import Foundation

extension String {
    var folded: String {
        trimmingCharacters(in: .whitespacesAndNewlines)
            .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "en_US_POSIX"))
    }

    /// Both extensions identify Markdown notes. MDX belongs to the plain text editor.
    var markdownSuffix: String? {
        let ending = suffix(9).lowercased()
        if ending.hasSuffix(".md") { return String(suffix(3)) }
        return ending == ".markdown" ? String(suffix(9)) : nil
    }

    var isMarkdownPath: Bool { markdownSuffix != nil }
    var stem: String { markdownSuffix.map { String(dropLast($0.count)) } ?? self }

    /// A short, lowercase extension wins during lookup. Preserve the full
    /// filename for other spellings and double extensions.
    var wikilinkPath: String {
        guard hasSuffix(".md") else { return self }
        let base = String(dropLast(3))
        return base.isMarkdownPath ? self : base
    }

    var slug: String {
        folded.split { !$0.isLetter && !$0.isNumber }.joined(separator: "-")
    }
}

struct SearchMatch {
    let path: String
    enum Rank: Int {
        case title, alias, titlePrefix, aliasPrefix, fuzzy, identity, context
    }

    let rank: Rank
    let score: Int

    static func precedes(_ left: Self, _ right: Self) -> Bool {
        if left.rank != right.rank { return left.rank.rawValue < right.rank.rawValue }
        if left.score != right.score { return left.score > right.score }
        return left.path.localizedStandardCompare(right.path) == .orderedAscending
    }
}

struct QuickOpenQuery {
    let text: String
    let forms: [String]

    init(_ text: String) {
        self.text = text
        forms = Self.forms(text)
    }

    static func forms(_ value: String) -> [String] {
        let stem = value.stem
        var variants = [value]
        if stem != value { variants.append(stem) }
        let slug = stem.slug
        if slug != stem { variants.append(slug) }
        return variants.filter { !$0.isEmpty }
    }
}

struct SearchEntry {
    let path: String
    let names: [String]
    private let title: [String]
    private let secondary: [String]
    private let identity: String
    private let context: String

    init(_ note: Note) {
        path = note.path
        let filename = (path as NSString).lastPathComponent
        names = ([note.title, filename.stem, path.stem, note.title.slug] + note.aliases).map(\.folded)
        title = QuickOpenQuery.forms(note.title.folded)
        secondary = ([filename] + note.aliases).flatMap { QuickOpenQuery.forms($0.folded) }
        let identifiers = [note.title] + note.aliases + [filename, filename.stem, note.type] + note.tags + [path]
        identity = identifiers.joined(separator: " ").folded
        context = [note.snippet, note.status].joined(separator: " ").folded
    }

    init(file: AssetReference) {
        path = file.path
        names = []
        title = QuickOpenQuery.forms(file.name.folded)
        secondary = []
        identity = [file.name, "File", file.path].joined(separator: " ").folded
        context = ""
    }

    func match(_ query: QuickOpenQuery) -> SearchMatch? {
        let terms = query.forms
        if title.contains(where: terms.contains) { return SearchMatch(path: path, rank: .title, score: 0) }
        if secondary.contains(where: terms.contains) { return SearchMatch(path: path, rank: .alias, score: 0) }
        if let match = prefix(query, in: title, rank: .titlePrefix) { return match }
        if let match = prefix(query, in: secondary, rank: .aliasPrefix) { return match }
        if let match = fuzzy(query) { return match }
        return substring(query, in: identity, rank: .identity)
            ?? substring(query, in: context, rank: .context)
    }

    private func substring(_ query: QuickOpenQuery, in text: String, rank: SearchMatch.Rank) -> SearchMatch? {
        guard let range = text.range(of: query.text) else { return nil }
        return SearchMatch(path: path, rank: rank, score: -range.lowerBound.utf16Offset(in: text))
    }

    private func prefix(_ query: QuickOpenQuery, in names: [String], rank: SearchMatch.Rank) -> SearchMatch? {
        let lengths = names.compactMap { name in
            query.forms.contains(where: name.hasPrefix) ? name.utf16.count : nil
        }
        guard let shortest = lengths.min() else { return nil }
        return SearchMatch(path: path, rank: rank, score: -shortest)
    }

    private func fuzzy(_ query: QuickOpenQuery) -> SearchMatch? {
        let names = title + secondary
        let scores = query.forms.compactMap { term in names.compactMap { score(term, in: $0) }.max() }
        guard let best = scores.max() else { return nil }
        return SearchMatch(path: path, rank: .fuzzy, score: best)
    }

    private func score(_ term: String, in text: String) -> Int? {
        var rest = text[...]
        var total = 0
        for character in term {
            guard let index = rest.firstIndex(of: character) else { return nil }
            total += index == rest.startIndex ? 3 : 1
            if index == text.startIndex || " -".contains(text[text.index(before: index)]) { total += 3 }
            rest = rest[index...].dropFirst()
        }
        return total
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
