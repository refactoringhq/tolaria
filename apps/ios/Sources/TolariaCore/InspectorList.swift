import Foundation

enum InspectorList {
    static func format(_ items: [String]) -> String {
        items.map { item in
            let needsQuotes = item.rangeOfCharacter(from: CharacterSet(charactersIn: ",\"'")) != nil
            if !needsQuotes && item == item.trimmingCharacters(in: .whitespaces) {
                return item
            }
            return (try? NoteValue.quoted(item)) ?? item
        }.joined(separator: ", ")
    }

    static func completing(_ draft: String, with suggestion: String) -> String {
        guard let items = editing(draft) else { return draft }
        let prior = items.dropLast().filter {
            !$0.isEmpty && $0.caseInsensitiveCompare(suggestion) != .orderedSame
        }
        return format(prior + [suggestion])
    }

    // Only the active item may have an unfinished quote. Never use this
    // tolerant parse for saving, or guess where a malformed earlier item ends.
    private static func editing(_ draft: String) -> [String]? {
        parts(draft) ?? parts(draft + "\"") ?? parts(draft + "'")
    }

    struct Suggestions {
        private let selected: Set<String>
        private let query: String

        init?(_ draft: String, multiple: Bool) {
            guard let items = multiple ? editing(draft) : [draft] else { return nil }
            query = items.last ?? ""
            selected = Set(items.dropLast().map(Self.key))
        }

        func matches(_ item: String) -> Bool {
            !item.isEmpty && !selected.contains(Self.key(item)) &&
                (query.isEmpty || item.localizedCaseInsensitiveContains(query))
        }

        func values(for name: String, in notes: [Note]) -> [String] {
            var seen = Set<String>()
            var results = [String]()
            for note in notes {
                let items = note.property(name)?.items ?? []
                for item in items where matches(item) && seen.insert(Self.key(item)).inserted {
                    results.append(item)
                }
            }
            return Array(results.sorted().prefix(12))
        }

        private static func key(_ item: String) -> String {
            item.lowercased()
        }
    }

    static func parts(_ text: String) -> [String]? {
        var result = [String]()
        var remaining = text[...]
        while true {
            guard let item = read(&remaining) else { return nil }
            result.append(item)
            if remaining.isEmpty { return result }
            guard remaining.first == "," else { return nil }
            remaining = remaining.dropFirst()
        }
    }

    private static func read(_ text: inout Substring) -> String? {
        text = text.drop(while: \.isWhitespace)
        if text.first == "\"" || text.first == "'" { return quoted(&text) }
        let part = text.prefix { $0 != "," }
        text = text[part.endIndex...]
        return part.trimmingCharacters(in: .whitespaces)
    }

    private static func quoted(_ text: inout Substring) -> String? {
        let pattern = #"^(?:"(?:\\.|[^"\\])*"|'(?:''|[^'])*')"#
        guard let range = text.range(of: pattern, options: .regularExpression) else { return nil }
        let fragment = text[range]
        text = text[range.upperBound...].drop(while: \.isWhitespace)
        if fragment.first == "'" { return fragment.dropFirst().dropLast().replacingOccurrences(of: "''", with: "'") }
        return try? JSONDecoder().decode(String.self, from: Data(fragment.utf8))
    }
}
