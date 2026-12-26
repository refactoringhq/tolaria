import Foundation
import Yams

enum NotePropertyError: Error {
    case invalidHeader
    case invalidKey
    case unsupportedValue
    case unsafeReplacement
}

struct NoteHeader: Hashable {
    private(set) var properties = [String: NoteProperty]()
    private(set) var editable = true

    init(_ yaml: String) throws {
        guard !yaml.isEmpty, let root = try Yams.compose(yaml: yaml) else { return }
        guard let mapping = root.mapping else { throw NotePropertyError.invalidHeader }
        let lines = yaml.split(omittingEmptySubsequences: false, whereSeparator: \.isNewline)
        editable = !yaml.trimmingCharacters(in: .whitespacesAndNewlines).hasPrefix("{")
        var previous = -1
        for (key, value) in mapping {
            let item = try NoteProperty(key: key, value: value, lines: lines)
            let canonical = Self.canonical(item.name)
            guard properties[canonical] == nil else { throw NotePropertyError.invalidHeader }
            properties[canonical] = item
            if item.line <= previous || key.mark?.column != 1 { editable = false }
            previous = item.line
        }
    }

    var fields: [String: String] {
        var result = [String: String]()
        for item in properties.values { result[item.name] = item.text }
        return result
    }

    func property(_ key: String) -> NoteProperty? {
        guard !properties.isEmpty else { return nil }
        return properties[key] ?? properties[Self.canonical(key)]
    }

    func items(_ key: String) -> [String] { property(key)?.items ?? [] }

    func first(_ key: String) -> String? { items(key).first }

    func flag(_ key: String) -> Bool {
        guard let item = property(key), !item.isList, let value = item.text else { return false }
        if ["yes", "true", "1"].contains(value.lowercased()) { return true }
        guard item.plain, let number = Double(value), number.isFinite else { return false }
        return number != 0
    }

    static func canonical(_ key: String) -> String {
        let normalized = key.lowercased().split(whereSeparator: \.isWhitespace).joined(separator: "_")
        return aliases[normalized] ?? normalized
    }

    // Matches the legacy mobile aliases in systemMetadata.ts.
    private static let aliases = [
        "archived": "_archived", "favorite": "_favorite", "favorite_index": "_favorite_index",
        "icon": "_icon", "is_a": "type", "sidebar_label": "_sidebar_label",
        "order": "_order", "sort": "_sort", "width": "_width"
    ]
}

struct NoteProperty: Hashable {
    let name: String
    let line: Int
    let items: [String]?
    let isList: Bool
    let plain: Bool
    let block: Bool

    init(key: Node, value: Node, lines: [Substring]) throws {
        guard let name = key.scalar?.string, !NoteHeader.canonical(name).isEmpty,
              let mark = key.mark, lines.indices.contains(mark.line - 1) else {
            throw NotePropertyError.invalidHeader
        }
        self.name = name
        line = mark.line - 1
        plain = value.scalar?.style == .plain
        block = value.scalar?.style == .literal || value.scalar?.style == .folded
        if let text = Self.scalar(value, lines: lines) {
            items = [text]
            isList = false
        } else {
            let entries = value.array()
            let strings = entries.compactMap { Self.scalar($0, lines: lines) }
            items = value.sequence != nil && entries.count == strings.count ? strings : nil
            isList = true
        }
    }

    var text: String? {
        guard let items else { return nil }
        guard isList else { return items.first }
        if items.contains(where: { $0.contains(",") || $0.isEmpty }) {
            return try? NoteValue.quoted(items)
        }
        return items.joined(separator: ", ")
    }

    // Unquoted [[links]] in old vaults are parsed by YAML as nested sequences.
    // Only reinterpret the literal wikilink syntax on the original line.
    private static func scalar(_ value: Node, lines: [Substring]) -> String? {
        if let scalar = value.scalar { return scalar.string }
        guard let mark = value.mark, lines.indices.contains(mark.line - 1), value.sequence != nil else {
            return nil
        }
        let suffix = lines[mark.line - 1].unicodeScalars.dropFirst(mark.column - 1)
        let raw = String(suffix)
        guard let link = raw.range(of: #"^\[\[[^\[\]]+\]\]"#, options: .regularExpression) else { return nil }
        return String(raw[link])
    }
}
