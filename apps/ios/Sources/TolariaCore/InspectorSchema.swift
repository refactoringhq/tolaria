import Foundation

/// A placeholder can open the same editor as a real value, but never changes the source by itself.
struct InspectorSchema {
    private(set) var properties = [TypeField]()
    private(set) var relationships = [TypeField]()
    private(set) var missingType: String?
    private(set) var canInitialize = false
    private var typeSlots = Set<String>()

    func isTypeField(_ field: TypeField) -> Bool {
        typeSlots.contains(Self.slot(field.key))
    }

    /// Keep the draft's spelling, then prefer the Type's values over recent vault values.
    static func statusChoices(current: String, definition: Note?, notes: [Note]) -> [String] {
        let declared = definition?.property("status")?.items ?? []
        var choices = current.isEmpty ? [] : [current]
        var seen = Set([statusKey(current)])
        let limit = choices.count + 8
        func include(_ values: some Sequence<String>) {
            for value in values {
                if choices.count == limit { break }
                let key = statusKey(value)
                if !key.isEmpty && seen.insert(key).inserted { choices.append(value) }
            }
        }
        include(declared)
        include(notes.lazy.map(\.status))
        return choices
    }

    private static func statusKey(_ text: String) -> String {
        text.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }

    // The dedicated icon row owns both icon and _icon. Never offer a second editable key for it.
    private static let standard = [
        TypeField(key: "status", value: ""), TypeField(key: "date", value: ""),
        TypeField(key: "url", value: ""), TypeField(key: "belongs_to", links: []),
        TypeField(key: "related_to", links: []), TypeField(key: "has", links: [])
    ]

    private static func slot(_ name: String) -> String {
        let key = TypeField.canonical(name)
        switch key {
        case "belongsto": return "belongs_to"
        case "relatedto": return "related_to"
        default: return key
        }
    }

    init(note: Note, catalog: TypeCollection) {
        guard !note.invalidFrontmatter else { return }
        canInitialize = MarkdownDocument(note.source).yaml.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        let section = catalog[note.type]
        let declared = section?.definition.map { TypeField.read(from: $0.note) } ?? []
        typeSlots = Set(declared.map { Self.slot($0.key) })
        if section?.definition == nil && !canInitialize { missingType = section?.name ?? note.type }
        let snapshot = InspectorSnapshot(note: note)
        var used = Set(snapshot.occupied.map(Self.slot))
        let missing = (declared + Self.standard).filter {
            snapshot.canAdd($0.key) && used.insert(Self.slot($0.key)).inserted
        }
        properties = missing.filter { $0.kind == .property }
        relationships = missing.filter { $0.kind == .relationship }
    }
}
