import Foundation

/// A Type is an ordinary Markdown file. Every edit returns a new document so
/// callers can keep the original source for a coordinated, compare-before-save write.
struct TypeDefinition: Hashable {
    enum Metadata: String {
        case icon = "_icon"
        case color
        case label = "_sidebar_label"
        case order = "_order"
        case sort = "_sort"
        case view
        case visible
        case template
        case listPropertiesDisplay = "_list_properties_display"

        var keys: [String] {
            switch self {
            case .color: [rawValue, "_color"]
            case .template: [rawValue, "_template"]
            case .listPropertiesDisplay: [rawValue, "list_properties_display", "listPropertiesDisplay"]
            default: [rawValue]
            }
        }
    }

    let note: Note
    private let header: NoteHeader

    init?(_ note: Note) {
        guard Self.isType(note), !note.invalidFrontmatter,
              let header = try? NoteHeader(MarkdownDocument(note.source).yaml) else { return nil }
        self.note = note
        self.header = header
    }

    var name: String { note.title }
    var icon: String? { first(.icon) }
    var color: String? { first(.color) }
    var label: String? { first(.label) }
    var order: Int? { first(.order).flatMap(Int.init) }
    var sort: String? { first(.sort) }
    var view: String? { first(.view) }
    var template: String? { first(.template) }
    var listPropertiesDisplay: [String] { header.items(key(for: .listPropertiesDisplay)) }
    var visible: Bool { header.property("visible") == nil || header.flag("visible") }

    var properties: [String: String] {
        note.fields.filter { TypeDefaults.acceptedKey($0.key) }
    }

    static func create(name: String, notes: [Note], now: Date) throws -> TypeDefinition {
        let type = TypeName(name)
        let title = type.normalized
        guard !title.isEmpty, !title.contains(where: \.isNewline) else { throw NoteCreationError.invalidType }
        guard try lookup(type, in: notes) == nil else { throw NoteCreationError.duplicateType }
        let path = try CreationPaths(notes).destination(stem: title, folder: nil, unique: false)
        let raw = "---\ntype: Type\n---\n\n# " + title + "\n"
        let note = Note(path: path, source: raw, modified: now)
        guard let definition = TypeDefinition(note), definition.name == title else {
            throw NoteCreationError.invalidType
        }
        return definition
    }

    static func lookup(_ requested: TypeName, in notes: [Note]) throws -> TypeDefinition? {
        let target = TypeName(requested.instanceName)
        let definitions = notes.filter(Self.isType)
        let pathMatches = definitions.filter(target.matchesPath)
        let matches = pathMatches.isEmpty ? definitions.filter(target.matches) : pathMatches
        guard matches.count < 2 else { throw NoteCreationError.duplicateType }
        return matches.first.flatMap(TypeDefinition.init)
    }

    func setting(_ field: Metadata, to value: String?, now: Date) throws -> TypeDefinition {
        let value = try Self.validated(value, for: field)
        let updated = try replacing(key(for: field), value: value, now: now)
        if field == .template && updated.template != value { throw NoteCreationError.invalidDefault }
        return updated
    }

    func settingProperty(_ key: String, to value: String?, now: Date) throws -> TypeDefinition {
        guard TypeDefaults.acceptedKey(key) else { throw NotePropertyError.invalidKey }
        return try replacing(key, value: value, now: now)
    }

    func settingRelationship(_ key: String, to links: [String], now: Date) throws -> TypeDefinition {
        var seen = Set<String>()
        var unique = [String]()
        for raw in links {
            guard let link = InspectorLink(raw) else { throw NoteCreationError.invalidDefault }
            if seen.insert(link.target.lowercased()).inserted { unique.append(link.raw) }
        }
        let value = unique.count > 1 ? try NoteValue.quoted(unique) : unique.first
        return try settingProperty(key, to: value, now: now)
    }

    private func key(for field: Metadata) -> String {
        field.keys.first { header.property($0) != nil } ?? field.rawValue
    }

    private func first(_ field: Metadata) -> String? { header.first(key(for: field)) }

    private func replacing(_ key: String, value: String?, now: Date) throws -> TypeDefinition {
        let source = try note.setting(key, to: value)
        let result = Note(path: note.path, source: source, modified: now)
        guard let definition = TypeDefinition(result) else { throw NoteCreationError.invalidType }
        return definition
    }

    private static func isType(_ note: Note) -> Bool {
        note.type.caseInsensitiveCompare("Type") == .orderedSame
    }

    private static func validated(_ value: String?, for field: Metadata) throws -> String? {
        guard let value else { return nil }
        if field == .template { return value }
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        return try typedValue(trimmed[...], field: field)
    }

    private static func typedValue(_ text: Substring, field: Metadata) throws -> String? {
        let trimmed = String(text)
        switch field {
        case .order:
            guard let order = Int(trimmed) else { throw NoteCreationError.invalidDefault }
            return String(order)
        case .visible:
            guard let visible = Bool(trimmed.lowercased()) else { throw NoteCreationError.invalidDefault }
            return visible ? nil : "false"
        default:
            return trimmed
        }
    }
}
