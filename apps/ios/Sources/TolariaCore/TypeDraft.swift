import Foundation

struct TypeDraft: Equatable, Identifiable {
    let original: TypeDefinition?
    let initialName: String
    var name: String
    var label: String
    var color: String
    var icon: String
    var sort: String
    var template: String
    var display: [String]
    var visible: Bool
    var fields: [TypeField]

    var id: String { original?.note.path ?? initialName }
    var normalized: String { original != nil && name == initialName ? initialName : TypeName(name).normalized }
    var renaming: Bool { normalized != initialName }
    var filename: String { CreationPaths.slug(normalized) + (original?.note.path.markdownSuffix ?? ".md") }
    var changed: Bool { self != TypeDraft(name: initialName, definition: original) }

    init(name: String, definition: TypeDefinition? = nil) {
        original = definition
        initialName = definition?.name ?? name
        self.name = initialName
        label = definition?.label ?? ""
        color = definition?.color ?? ""
        icon = definition?.icon ?? ""
        sort = definition?.sort ?? ""
        template = definition?.template ?? ""
        display = definition?.listPropertiesDisplay ?? []
        visible = definition?.visible ?? true
        fields = definition.map { TypeField.read(from: $0.note) } ?? []
    }

    mutating func upsert(_ field: TypeField, replacing previous: String? = nil) throws {
        var next = try field.normalized()
        let index = previous.flatMap { name in fields.firstIndex { $0.key == name } }
        if previous != nil && index == nil { throw NotePropertyError.invalidKey }
        if let index, fields[index].id == next.id { next.key = fields[index].key }
        try ensureAvailable(next.id, replacing: index)
        if let index { fields[index] = next } else { fields.append(next) }
    }

    private func ensureAvailable(_ key: String, replacing index: Int?) throws {
        if let existing = fields.firstIndex(where: { $0.id == key }) {
            guard existing == index else { throw NotePropertyError.invalidKey }
        } else if reserved(key) {
            throw NotePropertyError.invalidKey
        }
    }

    func edited(in notes: [Note], now: Date) throws -> Note {
        try validate(in: notes)
        let base = try original ?? TypeDefinition.create(name: initialName, notes: notes, now: now)
        let document = try metadata(base, now: now)
        let definition = try schema(document, now: now)
        guard renaming else { return definition.note }
        return try renamed(definition.note, now: now)
    }

    func validate(in notes: [Note]) throws {
        guard renaming || original == nil else { return }
        let target = normalized
        guard !target.isEmpty, !target.contains(where: \.isNewline), !target.contains("/"),
              !target.contains("\\"), target.rangeOfCharacter(from: .controlCharacters) == nil else {
            throw NoteCreationError.invalidType
        }
        let others = notes.filter { $0.path != original?.note.path }
        guard try TypeDefinition.lookup(TypeName(target), in: others) == nil else {
            throw NoteCreationError.duplicateType
        }
        _ = try CreationPaths(others).destination(stem: target, folder: nil, unique: false)
    }

    private func reserved(_ key: String) -> Bool {
        guard let note = original?.note else { return false }
        let yaml = MarkdownDocument(note.source).yaml
        guard let header = try? NoteHeader(yaml) else { return true }
        return header.properties.keys.contains { TypeField.canonical($0) == key }
    }

    private func metadata(_ base: TypeDefinition, now: Date) throws -> TypeDefinition {
        let defaultLabel = TypeCollection.plural(initialName)
        let header = renaming && label.folded == defaultLabel.folded ? "" : label
        let pairs: [(TypeDefinition.Metadata, (String, String))] = [
            (.icon, (icon, base.icon ?? "")), (.color, (color, base.color ?? "")),
            (.label, (header, base.label ?? "")), (.sort, (sort, base.sort ?? "")),
            (.visible, (String(visible), String(base.visible)))
        ]
        var result = base
        for (field, (value, prior)) in pairs where !value.utf8.elementsEqual(prior.utf8) {
            result = try result.setting(field, to: value, now: now)
        }
        if display != base.listPropertiesDisplay {
            let value = try display.isEmpty ? nil : NoteValue.quoted(display)
            result = try result.setting(.listPropertiesDisplay, to: value, now: now)
        }
        guard !template.utf8.elementsEqual((base.template ?? "").utf8) else { return result }
        return try result.settingTemplate(template, now: now)
    }

    private func schema(_ base: TypeDefinition, now: Date) throws -> TypeDefinition {
        var result = base
        let before = original.map { TypeField.read(from: $0.note) } ?? []
        for field in before where !fields.contains(where: { $0.key == field.key }) {
            result = try result.settingProperty(field.key, to: nil, now: now)
        }
        for field in fields where !before.contains(field) {
            result = try field.applying(to: result, now: now)
        }
        return result
    }

    private func renamed(_ note: Note, now: Date) throws -> Note {
        let newline = MarkdownDocument(note.source).newline
        let heading = "# \(normalized)"
        var body = note.body
        let first = body.firstIndex { !$0.isWhitespace }
        if let first, body[first...].hasPrefix("# ") {
            let end = body[first...].firstIndex(where: \.isNewline) ?? body.endIndex
            body.replaceSubrange(first..<end, with: heading)
        } else {
            body = heading + newline + (body.isEmpty ? "" : newline + body)
        }
        let destination = filename
        let content = note.replacingBody(body)
        let updated = Note(path: destination, source: content, modified: now)
        guard updated.title == normalized else { throw NoteCreationError.invalidType }
        guard note.field("title")?.folded == initialName.folded else { return updated }
        let named = try updated.setting("title", to: normalized)
        return Note(path: destination, source: named, modified: now)
    }
}

extension TypeDefinition {
    func settingTemplate(_ text: String, now: Date) throws -> TypeDefinition {
        if text.isEmpty { return try setting(.template, to: nil, now: now) }
        let result = try replacingScalar(with: NoteValue.quoted(text), now: now) {
            try setting(.template, to: $0, now: now)
        }
        guard result.template?.utf8.elementsEqual(text.utf8) == true else {
            throw NotePropertyError.unsafeReplacement
        }
        return result
    }

    func settingTypedProperty(_ key: String, to value: String, now: Date) throws -> TypeDefinition {
        let pattern = #"^(?:true|false|-?(?:0|[1-9]\d*)(?:\.\d+)?)$"#
        guard value.range(of: pattern, options: .regularExpression) != nil,
              note.property(key)?.plain == false else { return try settingProperty(key, to: value, now: now) }
        let result = try replacingScalar(with: value, now: now) {
            try settingProperty(key, to: $0, now: now)
        }
        guard result.note.field(key) == value, result.note.property(key)?.plain == true else {
            throw NotePropertyError.unsafeReplacement
        }
        return result
    }

    private func replacingScalar(
        with literal: String, now: Date, scaffold make: (String) throws -> TypeDefinition
    ) throws -> TypeDefinition {
        // An arbitrary template can itself look like a YAML flow list. Make the scalar
        // location with the regular surgical editor, then insert one validated YAML value.
        let token = UUID().uuidString
        let scaffold = try make(token)
        let marker = try NoteValue.quoted(token)
        guard !note.source.contains(token), let range = scaffold.note.source.range(of: marker) else {
            throw NotePropertyError.unsafeReplacement
        }
        let source = scaffold.note.source.replacingCharacters(in: range, with: literal)
        let replacement = Note(path: note.path, source: source, modified: now)
        guard let result = TypeDefinition(replacement) else {
            throw NotePropertyError.unsafeReplacement
        }
        return result
    }
}
