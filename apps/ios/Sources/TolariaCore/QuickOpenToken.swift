import Foundation

enum QuickOpenRelationship: String, CaseIterable {
    case linked, unlinked, parent
}

enum QuickOpenContent: String, CaseIterable {
    case tasks, images, links
}

/// Property search is explicit. Never add YAML keys or values to the free-text
/// index, suggestions, search history or result snippets.
struct QuickOpenProperty: Hashable {
    let field: String
    let key: String
    let value: String
    let contains: Bool

    init?(_ field: String, value: String, contains: Bool = false) {
        let name = field.trimmingCharacters(in: .whitespacesAndNewlines)
        let key = NoteHeader.canonical(name)
        guard !key.isEmpty, !key.hasPrefix("_"), !name.contains(where: \.isNewline) else { return nil }
        self.field = name
        self.key = key
        self.value = value.trimmingCharacters(in: .whitespacesAndNewlines)
        self.contains = contains
    }

    func matches(_ note: Note) -> Bool {
        guard let items = note.inspectorProperties[key]?.items else { return false }
        let expected = value.folded
        if expected.isEmpty { return items.contains { !$0.folded.isEmpty } }
        return items.contains { contains ? $0.folded.contains(expected) : $0.folded == expected }
    }
}

enum QuickOpenToken: Hashable {
    case quick(QuickOpenFilter)
    case relationship(QuickOpenRelationship)
    case content(QuickOpenContent)
    case property(QuickOpenProperty)

    var quick: QuickOpenFilter? {
        if case .quick(let option) = self { return option }
        return nil
    }

    fileprivate func replaces(_ previous: Self) -> Bool {
        switch (self, previous) {
        case (.quick(.type), .quick(.type)), (.quick(.folder), .quick(.folder)), (.relationship, .relationship):
            return true
        case (.property(let next), .property(let old)): return next.key == old.key
        default: return false
        }
    }
}

extension Array where Element == QuickOpenToken {
    mutating func toggle(_ option: QuickOpenToken) {
        if let position = firstIndex(of: option) {
            remove(at: position)
        } else {
            removeAll(where: option.replaces)
            append(option)
        }
    }
}
