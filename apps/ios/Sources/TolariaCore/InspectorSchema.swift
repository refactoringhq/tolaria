import Foundation

/// A placeholder can open the same editor as a real value, but never changes the source by itself.
struct InspectorSchema {
    private(set) var properties = [TypeField]()
    private(set) var relationships = [TypeField]()
    private(set) var missingType: String?
    private(set) var canInitialize = false

    init(note: Note, catalog: TypeCollection) {
        guard !note.invalidFrontmatter else { return }
        canInitialize = MarkdownDocument(note.source).yaml.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        let section = catalog[note.type]
        guard let definition = section?.definition else {
            if !canInitialize { missingType = section?.name ?? note.type }
            return
        }
        let snapshot = InspectorSnapshot(note: note)
        let missing = TypeField.read(from: definition.note).filter { snapshot.canAdd($0.key) }
        properties = missing.filter { $0.kind == .property }
        relationships = missing.filter { $0.kind == .relationship }
    }
}
