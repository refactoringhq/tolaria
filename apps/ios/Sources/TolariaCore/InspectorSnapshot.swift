import Foundation

enum InspectorWordCount {
    /// Match whitespace splitting without building an array of substrings for a long note.
    static func count(_ body: String) throws -> Int {
        try Task.checkCancellation()
        var words = 0
        var inWord = false
        var remaining = 4096
        for character in body {
            if remaining == 0 {
                try Task.checkCancellation()
                remaining = 4096
            }
            remaining -= 1
            let isWordCharacter = !character.isWhitespace
            if isWordCharacter && !inWord { words += 1 }
            inWord = isWordCharacter
        }
        return words
    }
}

struct InspectorField: Identifiable, Hashable {
    let key: String
    let text: String
    let kind: InspectorKind
    var id: String { key }

    let switchValue: Bool?

    init(_ item: NoteProperty, displayModes: [String: InspectorKind] = [:]) {
        key = item.name
        let name = item.name.trimmingCharacters(in: .whitespacesAndNewlines)
        kind = displayModes[name] ?? InspectorKind.read(item)
        text = item.isList || kind == .list ? InspectorList.format(item.items ?? []) : item.text ?? ""
        switchValue = kind == .boolean && !item.isList ? Self.boolean(text) : nil
    }

    private static func boolean(_ value: String) -> Bool? {
        switch value.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "1", "true", "on", "yes": true
        case "0", "false", "off", "no": false
        default: nil
        }
    }
}

struct InspectorLink: Hashable {
    let raw: String
    let target: String
    let display: String

    init?(_ value: String) {
        guard value.hasPrefix("[["), value.hasSuffix("]]") else { return nil }
        let content = value.dropFirst(2).dropLast(2)
        guard !content.contains("["), !content.contains("]") else { return nil }
        let pieces = content.split(separator: "|", maxSplits: 1, omittingEmptySubsequences: false)
        guard let name = pieces.first?.trimmingCharacters(in: .whitespaces), !name.isEmpty else { return nil }
        raw = value
        target = name
        display = pieces.count == 2 ? pieces[1].trimmingCharacters(in: .whitespaces) : name
    }
}

struct InspectorRelationship: Identifiable, Hashable {
    let key: String
    let links: [InspectorLink]
    let values: [String]
    private let positions: [Int]
    var id: String { key }

    /// Keep empty slots in their original positions. A visible row index can
    /// differ from the index in a partially populated relationship array.
    init?(key: String, values: [String]) {
        let positions = values.indices.filter { !values[$0].allSatisfy(\.isWhitespace) }
        let links = positions.compactMap { InspectorLink(values[$0]) }
        let emptyGroup = values.isEmpty && TypeField.isRelationshipKey(InspectorSchema.slot(key))
        guard links.count == positions.count, !links.isEmpty || emptyGroup else { return nil }
        self.key = key
        self.links = links
        self.values = values
        self.positions = positions
    }

    func removing(_ index: Int) throws -> String? {
        guard positions.indices.contains(index) else { throw NotePropertyError.unsafeReplacement }
        guard links.count > 1 else { return nil }
        var items = values
        items.remove(at: positions[index])
        return try NoteValue.quoted(items)
    }

    func replacing(_ index: Int, with link: InspectorLink) throws -> [String] {
        guard positions.indices.contains(index) else { throw NotePropertyError.unsafeReplacement }
        var items = values
        items[positions[index]] = link.raw
        return items
    }
}

/// Preserve property spelling and scalar type. Hide private metadata and protect
/// values the inspector cannot safely edit, including nested YAML mappings.
struct InspectorSnapshot {
    let occupied: Set<String>
    let fields: [InspectorField]
    let relationships: [InspectorRelationship]

    init(note: Note, displayModes: [String: InspectorKind] = [:]) {
        let properties = note.inspectorProperties
        occupied = Set(properties.keys.map(InspectorSchema.slot))
        var simple = [InspectorField]()
        var related = [InspectorRelationship]()
        for item in properties.values.sorted(by: { $0.line < $1.line }) {
            let key = NoteHeader.canonical(item.name)
            guard Self.visible(key), let values = item.items else { continue }
            if Self.isRelationship(key), let group = InspectorRelationship(key: item.name, values: values) {
                related.append(group)
            } else {
                simple.append(InspectorField(item, displayModes: displayModes))
            }
        }
        fields = simple
        relationships = related
    }

    func canAdd(_ name: String) -> Bool {
        let key = NoteHeader.canonical(name)
        return Self.visible(key) && !occupied.contains(InspectorSchema.slot(name)) && !name.contains(where: \.isNewline)
    }

    func group(for name: String) -> InspectorRelationship? {
        // An existing group must be edited with its stored YAML key, never a presentation alias.
        let key = NoteHeader.canonical(name)
        return relationships.first { NoteHeader.canonical($0.key) == key }
    }

    func canAddRelationship(_ name: String) -> Bool {
        Self.isRelationship(NoteHeader.canonical(name)) && (canAdd(name) || group(for: name) != nil)
    }

    func adding(_ target: String, for name: String) throws -> String {
        guard canAddRelationship(name), let link = InspectorLink("[[" + target + "]]") else {
            throw NotePropertyError.invalidKey
        }
        guard let existing = group(for: name) else { return link.raw }
        guard !existing.links.contains(where: { $0.target.caseInsensitiveCompare(target) == .orderedSame }) else {
            throw NotePropertyError.unsafeReplacement
        }
        return try NoteValue.quoted(existing.values + [link.raw])
    }

    private static func visible(_ key: String) -> Bool {
        !key.isEmpty && !key.hasPrefix("_") && key != "type"
    }

    private static func isRelationship(_ key: String) -> Bool {
        !["tags", "aliases", "title", "status", "color", "template", "view", "visible"].contains(key)
    }
}
