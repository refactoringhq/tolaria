import Foundation
import Yams

/// Mirrors the desktop typeInstanceDefaults fixture. Schema placeholders,
/// presentation settings and a Type's own identity stay on the definition.
enum TypeDefaults {
    private static let excluded: Set<String> = [
        "type", "isa", "title", "aliases", "archived", "owner", "cadence", "color", "icon", "order",
        "sidebarlabel", "template", "sort", "view", "visible", "organized", "favorite", "favoriteindex",
        "created", "modified", "listpropertiesdisplay", "notelistproperties", "width"
    ]

    static func lines(for note: Note) throws -> [String] {
        let yaml = MarkdownDocument(note.source).yaml
        guard let mapping = try Yams.compose(yaml: yaml)?.mapping else { throw NoteCreationError.invalidType }
        let rows = yaml.split(omittingEmptySubsequences: false, whereSeparator: \.isNewline)
        var grouped = [Group: [String]]()
        var seen = Set<String>()
        for (key, value) in mapping {
            let item = try NoteProperty(key: key, value: value, lines: rows)
            guard acceptedKey(item.name), let field = try Field(item: item, value: value) else { continue }
            guard seen.insert(compact(item.name)).inserted else { continue }
            grouped[field.group, default: []].append(field.line)
        }
        return Group.allCases.flatMap { grouped[$0] ?? [] }
    }

    static func acceptedKey(_ key: String) -> Bool {
        let normalized = NoteHeader.canonical(key)
        return !normalized.hasPrefix("_") && !excluded.contains(compact(normalized))
    }

    static func text(_ value: String) throws -> String {
        let ambiguous = ["y", "n", "yes", "no", "true", "false", "on", "off", "null"]
        let simple = #"^[\p{L}][\p{L}\p{N} _-]*$"#
        let plain = value.range(of: simple, options: .regularExpression) != nil && value.last != " "
        if plain && !ambiguous.contains(value.lowercased()) { return value }
        return try NoteValue.quoted(value)
    }

    private static func compact(_ key: String) -> String {
        key.lowercased().filter { !$0.isWhitespace && $0 != "_" && $0 != "-" }
    }

    private enum Group: CaseIterable {
        case status, property, relationship
    }

    private struct Field {
        let group: Group
        let line: String

        init?(item: NoteProperty, value: Node) throws {
            guard let values = item.items, !values.isEmpty else { return nil }
            let links = values.compactMap(InspectorLink.init)
            let key = try NoteValue.encodedKey(item.name)
            if !links.isEmpty {
                group = .relationship
                line = Self.yaml(key, values: try links.map { try NoteValue.quoted($0.raw) })
                return
            }
            guard !Self.placeholder(item) else { return nil }
            let nodes = item.isList ? value.array() : [value]
            let encoded = try nodes.compactMap(Self.scalar)
            guard !encoded.isEmpty, encoded.count == values.count else { return nil }
            group = NoteHeader.canonical(item.name) == "status" ? .status : .property
            line = Self.yaml(key, values: encoded)
        }

        private static func scalar(_ node: Node) throws -> String? {
            guard let scalar = node.scalar else { return nil }
            let value = scalar.string
            guard !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
            guard scalar.style == .plain else { return try NoteValue.quoted(value) }
            if ["null", "~"].contains(value.lowercased()) { return nil }
            if ["true", "false"].contains(value.lowercased()) { return value.lowercased() }
            let number = #"^-?(?:0|[1-9]\d*)(?:\.\d+)?$"#
            if value.range(of: number, options: .regularExpression) != nil { return value }
            return try TypeDefaults.text(value)
        }

        private static func yaml(_ key: String, values: [String]) -> String {
            if values.count == 1 { return key + ": " + values[0] }
            return key + ":" + values.map { "\n  - " + $0 }.joined()
        }

        private static func placeholder(_ property: NoteProperty) -> Bool {
            let normalized = NoteHeader.canonical(property.name).replacingOccurrences(of: "-", with: "_")
            return ["has", "belongs_to", "related_to"].contains(normalized) || normalized.hasPrefix("has_")
        }
    }
}
