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
        let prior = parts(draft)?.dropLast().filter {
            !$0.isEmpty && $0.caseInsensitiveCompare(suggestion) != .orderedSame
        } ?? []
        return format(prior + [suggestion])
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
