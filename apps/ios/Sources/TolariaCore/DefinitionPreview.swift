import Foundation

/// A draft need not have a name yet. Only complete filters can produce a preview.
struct SavedViewSample: Sendable {
    private static let limit = 3
    private(set) var notes: [Note] = []
    private(set) var count = 0

    init?(_ draft: ViewDraft, notes source: [Note], now: Date = Date()) throws {
        guard draft.filters.valid else { return nil }
        let order = ViewSort(draft.sort)
        for (index, note) in source.enumerated() {
            if index.isMultiple(of: 32) { try Task.checkCancellation() }
            guard !note.archived, draft.filters.matches(note, now: now) else { continue }
            count += 1
            if order.field == "modified" {
                appendInLibraryOrder(note, newestFirst: order.descending)
            } else {
                notes.append(note)
            }
        }
        try Task.checkCancellation()
        // Mixed numeric and textual values can compare differently in a partial sort.
        // Use the identical full ordering as the saved view, then retain only three notes.
        if order.field != "modified" { notes = Array(order.ordered(notes).prefix(Self.limit)) }
    }

    private mutating func appendInLibraryOrder(_ note: Note, newestFirst: Bool) {
        if newestFirst && notes.count == Self.limit { return }
        notes.insert(note, at: newestFirst ? notes.count : 0)
        if notes.count > Self.limit { notes.removeLast() }
    }
}

struct TypeDraftSample {
    let label: String
    let template: String
    let fields: [TypeField]
    let additional: Int

    init(_ draft: TypeDraft) {
        let custom = draft.label.trimmingCharacters(in: .whitespacesAndNewlines)
        let inherited = draft.renaming && custom.folded == TypeCollection.plural(draft.initialName).folded
        label = inherited || custom.isEmpty ? TypeCollection.plural(draft.normalized) : custom
        template = String(draft.template.prefix(240)).trimmingCharacters(in: .whitespacesAndNewlines)
        fields = Self.summary(draft.fields)
        additional = draft.fields.count - fields.count
    }

    private static func summary(_ fields: [TypeField]) -> [TypeField] {
        let status = fields.first { $0.id == "status" }
        let parent = fields.first { $0.kind == .relationship && !$0.links.isEmpty && $0.id != status?.id }
        let others = fields.lazy.filter { $0.id != status?.id && $0.id != parent?.id }
        let remaining = 4 - [status, parent].compactMap { $0 }.count
        return [status].compactMap { $0 } + others.prefix(remaining) + [parent].compactMap { $0 }
    }

    static func count(_ draft: TypeDraft, in library: Library, definitions: [TypeDefinition]) throws -> Int {
        var identity = TypeDraft(name: draft.initialName, definition: draft.original)
        identity.name = draft.name
        identity.label = draft.label
        let note = try identity.edited(in: library.notes, now: Date())
        guard let edited = TypeDefinition(note) else { throw NoteCreationError.invalidType }
        let others = definitions.filter { $0.note.path != draft.original?.note.path }
        let projected = TypeCollection(names: library.types, definitions: others + [edited])
        // A rename also rewrites notes associated through the previous aliases. A label change alone does not.
        let previous = draft.renaming ? TypeCollection(names: library.types, definitions: definitions) : nil
        let priorName = draft.initialName.folded
        var total = 0
        for (index, item) in library.notes.enumerated() {
            if index.isMultiple(of: 64) { try Task.checkCancellation() }
            guard !item.archived else { continue }
            if previous?.canonical(item.type).folded == priorName || projected.canonical(item.type) == edited.name {
                total += 1
            }
        }
        return total
    }
}
