import Foundation

struct TypeField: Identifiable, Equatable {
    enum Kind { case property, relationship }

    var key: String
    var value: String
    var links: [String]
    var kind: Kind

    var id: String { Self.canonical(key) }
    var placeholder: Bool { Self.isRelationshipKey(key) }

    init(key: String, value: String) {
        self.key = key
        self.value = value
        kind = .property
        links = []
    }

    init(key: String, links: [String], placeholder: String = "") {
        self.key = key
        self.links = links
        kind = .relationship
        value = placeholder
    }

    private init?(_ item: NoteProperty) {
        guard TypeDefaults.acceptedKey(item.name), let values = item.items else { return nil }
        let links = values.compactMap(InspectorLink.init).map(\.raw)
        if !links.isEmpty && links.count == values.count {
            self.init(key: item.name, links: links)
        } else if Self.isRelationshipKey(item.name) {
            self.init(key: item.name, links: [], placeholder: item.text ?? "")
        } else {
            self.init(key: item.name, value: item.isList ? InspectorList.format(values) : item.text ?? "")
        }
    }

    static func read(from note: Note) -> [TypeField] {
        guard let header = try? NoteHeader(MarkdownDocument(note.source).yaml) else { return [] }
        return header.properties.values.sorted { $0.line < $1.line }.compactMap(TypeField.init)
    }

    static func canonical(_ key: String) -> String {
        NoteHeader.canonical(key.trimmingCharacters(in: .whitespacesAndNewlines))
            .replacingOccurrences(of: "-", with: "_")
    }

    func normalized() throws -> TypeField {
        let name = key.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty, TypeDefaults.acceptedKey(name), !name.contains(where: \.isNewline),
              name.rangeOfCharacter(from: .controlCharacters) == nil else { throw NotePropertyError.invalidKey }
        if kind == .property {
            guard !placeholder else { throw NotePropertyError.invalidKey }
            _ = try encodedValue()
            return TypeField(key: name, value: value)
        }
        let filtered = try uniqueLinks()
        guard !filtered.isEmpty || placeholder else { throw NoteCreationError.invalidDefault }
        return TypeField(key: placeholder ? id : name, links: filtered, placeholder: value)
    }

    func applying(to definition: TypeDefinition, now: Date) throws -> TypeDefinition {
        if kind == .relationship, !links.isEmpty {
            return try definition.settingRelationship(key, to: links, now: now)
        }
        let target = try encodedValue()
        let previous = definition.note.property(key)
        let reset = previous?.isList == true && !target.hasPrefix("[")
        let current = reset ? try definition.settingProperty(key, to: nil, now: now) : definition
        return try current.settingTypedProperty(key, to: target, now: now)
    }

    private static func isRelationshipKey(_ key: String) -> Bool {
        let name = canonical(key)
        return ["has", "belongs_to", "related_to"].contains(name) || name.hasPrefix("has_")
    }

    private func uniqueLinks() throws -> [String] {
        var seen = Set<String>()
        return try links.compactMap { raw in
            let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !text.isEmpty else { return nil }
            let wrapped = text.hasPrefix("[[") ? text : "[[\(text)]]"
            guard let link = InspectorLink(wrapped), !text.contains(where: \.isNewline) else {
                throw NoteCreationError.invalidDefault
            }
            return seen.insert(link.target.folded).inserted ? link.raw : nil
        }
    }

    private func encodedValue() throws -> String {
        let text = value.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.contains(",") {
            guard let list = InspectorList.parts(text) else { throw NoteCreationError.invalidDefault }
            return try NoteValue.quoted(list.filter { !$0.isEmpty })
        }
        if ["yes", "true"].contains(text.lowercased()) { return "true" }
        if ["no", "false"].contains(text.lowercased()) { return "false" }
        return text
    }
}
