import Foundation

struct ListPropertyChip: Equatable, Sendable {
    let label: String
    let tone: String

    static func status(_ value: String) -> Self {
        let color = value == "Shipped" ? "green" : value == "Active" ? "blue" : "orange"
        return Self(label: value, tone: color)
    }

    static func tag(_ value: String) -> Self {
        let tones = ["blue", "green", "orange", "purple", "red"]
        let sum = value.unicodeScalars.reduce(0) { $0 + Int(String($1).utf16.first ?? 0) }
        return Self(label: value, tone: tones[sum % tones.count])
    }
}

extension VaultListPreferences {
    func chips(
        for note: Note, keys: [String], library: Library, definitions: [String: TypeDefinition] = [:]
    ) -> [ListPropertyChip] {
        let fallback = definitions[note.type.folded]?.listPropertiesDisplay ?? []
        let context = ChipContext(note: note, library: library, definitions: definitions, modes: displayModes)
        return (keys.isEmpty ? fallback : keys).map(ChipField.init).flatMap(context.chips)
    }
}

private struct ChipContext {
    let note: Note
    let library: Library
    let definitions: [String: TypeDefinition]
    let modes: [String: InspectorKind]

    func chips(_ field: ChipField) -> [ListPropertyChip] {
        switch field.name.lowercased() {
        case "": return []
        case "type", "isa", "is_a": return [ListPropertyChip(label: note.type, tone: tone(note))]
        case "status": return note.status.isEmpty ? [] : [.status(note.status)]
        case "tags": return note.tags.filter { !$0.isEmpty }.map(ListPropertyChip.tag)
        default: return properties(field)
        }
    }

    private func properties(_ field: ChipField) -> [ListPropertyChip] {
        guard let item = property(field) else {
            guard field.builtIn else { return [] }
            return [ChipValue(text: note.value(for: field.name), mode: .text).display].compactMap { $0 }
        }
        let mode = modes[item.name] ?? InspectorKind.suggested(for: item.name)
        return (item.items ?? []).compactMap { value in
            if let link = InspectorLink(value) { return relationship(link) }
            return ChipValue(text: value, mode: mode).display
        }
    }

    private func property(_ field: ChipField) -> NoteProperty? {
        if let direct = note.property(field.name) { return direct }
        let name = field.normalized
        let matching = note.fields.keys.filter { ChipField($0).normalized == name }
        guard matching.count == 1, let actual = matching.first else { return nil }
        return note.property(actual)
    }

    private func relationship(_ link: InspectorLink) -> ListPropertyChip {
        guard let related = library.resolve(link.target) else {
            return ListPropertyChip(label: link.display, tone: "gray")
        }
        return ListPropertyChip(label: related.title, tone: tone(related))
    }

    private func tone(_ source: Note) -> String {
        definitions[source.type.folded]?.color ?? "gray"
    }
}

private struct ChipField {
    let name: String

    init(_ raw: String) {
        name = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    var normalized: String {
        name.lowercased().split { $0 == "-" || $0.isWhitespace }.joined(separator: "_")
    }

    var builtIn: Bool {
        ["title", "filename", "favorite", "archived", "body"].contains(name.folded)
    }
}

private struct ChipValue {
    let text: String
    let mode: InspectorKind

    var display: ListPropertyChip? {
        let value = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !value.isEmpty else { return nil }
        if mode == .status { return .status(shortened(value)) }
        if mode == .date || mode == .text, let date = InspectorDate.parse(value) {
            return ListPropertyChip(label: date.formatted(.dateTime.month(.wide).day().year()), tone: "gray")
        }
        if let link = webLabel {
            return ListPropertyChip(label: shortened(link), tone: "blue")
        }
        return ListPropertyChip(label: shortened(value), tone: "gray")
    }

    private var webLabel: String? {
        guard mode == .url || mode == .text else { return nil }
        let value = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if let url = InspectorKind.webURL(value) { return url.host }
        guard mode == .url else { return nil }
        return InspectorKind.webURL("https://" + value)?.host ?? value
    }

    private func shortened(_ value: String) -> String {
        value.count > 40 ? String(value.prefix(37)) + "..." : value
    }
}
