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

    // Filename and icon have dedicated controls. Neither is a frontmatter placeholder.
    private static let metadata = ["title", "date", "url", "tags"]
    private static let groups = ["belongs_to", "related_to"]
    private static let standard = (["status"] + metadata).map { TypeField(key: $0, value: "") }
        + (groups + ["has"]).map { TypeField(key: $0, links: []) }

    static func slot(_ name: String) -> String {
        let key = TypeField.canonical(name)
        switch key {
        case "belongsto": return "belongs_to"
        case "relatedto": return "related_to"
        default: return key
        }
    }

    init(note: Note, catalog: TypeCollection, snapshot: InspectorSnapshot? = nil) {
        guard !note.invalidFrontmatter else { return }
        canInitialize = note.hasEmptyFrontmatter
        let section = catalog[note.type]
        let declared = section?.definition.map { TypeField.read(from: $0.note) } ?? []
        typeSlots = Set(declared.map { Self.slot($0.key) })
        if section?.definition == nil && !canInitialize { missingType = section?.name ?? note.type }
        let snapshot = snapshot ?? InspectorSnapshot(note: note)
        var used = Set<String>()
        let missing = (declared + Self.standard).filter {
            snapshot.canAdd($0.key) && used.insert(Self.slot($0.key)).inserted
        }
        properties = missing.filter { $0.kind == .property }
        relationships = missing.filter { $0.kind == .relationship }
    }

    struct Row<Value>: Identifiable {
        let key: String
        let value: Value?
        var id: String { key }
    }

    /// Only the form uses this ordering. The original spelling always goes to the editor.
    func propertyRows(in snapshot: InspectorSnapshot) -> [Row<InspectorField>] {
        rows(snapshot.fields, by: \.key, adding: properties, first: Self.metadata)
            .filter { Self.slot($0.key) != "status" }
    }

    func relationshipRows(in snapshot: InspectorSnapshot) -> [Row<InspectorRelationship>] {
        rows(snapshot.relationships, by: \.key, adding: relationships, first: Self.groups)
    }

    private func rows<Value>(
        _ values: [Value], by key: KeyPath<Value, String>, adding missing: [TypeField], first keys: [String]
    ) -> [Row<Value>] {
        let existing = values.map { Row(key: $0[keyPath: key], value: $0) }
        let suggestions = missing.map { Row<Value>(key: $0.key, value: nil) }
        func priority(_ item: Row<Value>) -> Int { keys.firstIndex(of: Self.slot(item.key)) ?? keys.count }
        return (existing + suggestions).sorted { priority($0) < priority($1) }
    }
}
