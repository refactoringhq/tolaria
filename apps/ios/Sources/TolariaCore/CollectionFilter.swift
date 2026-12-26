import Foundation

/// Scoped matching uses the labels visible in the list. Quick Open keeps its independent identity ranking.
struct CollectionFilter {
    private let query: String

    private let preferences: VaultListPreferences

    init(_ query: String, preferences: VaultListPreferences = VaultListPreferences()) {
        self.query = query.scopedText
        self.preferences = preferences
    }

    var isEmpty: Bool { query.isEmpty }

    func matches(_ note: Note, library: Library, display: [String]) -> Bool {
        guard !isEmpty else { return true }
        let labels = preferences.chips(for: note, keys: display, library: library).map(\.label)
        let text = ([note.title, note.snippet] + labels).joined(separator: " ")
        return text.scopedText.contains(query)
    }

    func filter(_ notes: [Note], in library: Library, display: (Note) -> [String]) -> [Note] {
        guard !isEmpty else { return notes }
        return notes.filter { matches($0, library: library, display: display($0)) }
    }
}

private extension String {
    var scopedText: String {
        decomposedStringWithCompatibilityMapping
            .replacingOccurrences(of: #"\p{M}"#, with: "", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }
}

extension Library {
    func matches(_ note: Note, query: String, display: [String]) -> Bool {
        CollectionFilter(query).matches(note, library: self, display: display)
    }
}
