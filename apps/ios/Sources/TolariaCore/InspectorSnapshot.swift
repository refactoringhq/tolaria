import Foundation

struct InspectorField: Identifiable, Hashable {
    let key: String
    let text: String
    let kind: InspectorKind
    var id: String { key }

    init(_ item: NoteProperty) {
        key = item.name
        kind = InspectorKind.read(item)
        text = kind == .list ? InspectorList.format(item.items ?? []) : item.text ?? ""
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
    var id: String { key }

    func removing(_ index: Int) throws -> String? {
        var items = links.map(\.raw)
        guard items.indices.contains(index) else { throw NotePropertyError.unsafeReplacement }
        items.remove(at: index)
        return items.isEmpty ? nil : try NoteValue.quoted(items)
    }
}

/// Preserve property spelling and scalar type. Hide private metadata and protect
/// values the inspector cannot safely edit, including nested YAML mappings.
struct InspectorSnapshot {
    private let occupied: Set<String>
    let fields: [InspectorField]
    let relationships: [InspectorRelationship]

    init(note: Note) {
        let header = try? NoteHeader(MarkdownDocument(note.source).yaml)
        let properties = header?.properties ?? [:]
        occupied = Set(properties.keys)
        var simple = [InspectorField]()
        var related = [InspectorRelationship]()
        for item in properties.values.sorted(by: { $0.line < $1.line }) {
            let key = NoteHeader.canonical(item.name)
            guard Self.visible(key), let values = item.items else { continue }
            if let links = Self.relationshipLinks(values, key: key) {
                related.append(InspectorRelationship(key: item.name, links: links))
            } else {
                simple.append(InspectorField(item))
            }
        }
        fields = simple
        relationships = related
    }

    func canAdd(_ name: String) -> Bool {
        let key = NoteHeader.canonical(name)
        return Self.visible(key) && !occupied.contains(key) && !name.contains(where: \.isNewline)
    }

    func group(for name: String) -> InspectorRelationship? {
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
        return try NoteValue.quoted(existing.links.map(\.raw) + [link.raw])
    }

    private static func relationshipLinks(_ values: [String], key: String) -> [InspectorLink]? {
        guard isRelationship(key), !values.isEmpty else { return nil }
        let links = values.compactMap(InspectorLink.init)
        return links.count == values.count ? links : nil
    }

    private static func visible(_ key: String) -> Bool {
        !key.isEmpty && !key.hasPrefix("_") && key != "type"
    }

    private static func isRelationship(_ key: String) -> Bool {
        !["tags", "aliases", "title", "status", "color", "template", "view", "visible"].contains(key)
    }
}
