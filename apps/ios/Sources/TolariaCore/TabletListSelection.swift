import Foundation

/// A split view needs the same order and filter as its visible list when a
/// successful edit moves the selected note out of that list.
struct TabletListSelection: Equatable {
    let query: String
    let sortByTitle: Bool

    func collection(for note: Note, in scope: CollectionScope, rows: [Note]) -> CollectionScope? {
        guard !rows.contains(where: { $0.path == note.path }) else {
            // Choosing the same collection clears a filter hiding a new row.
            return query.isEmpty ? nil : scope
        }
        if note.archived { return .archive }
        if note.inInbox { return .inbox }
        return note.inAllNotes ? .all : .type(note.type)
    }

    func first(
        in rows: [Note], library: Library, preferences: VaultListPreferences, display: (Note) -> [String]
    ) -> Note? {
        let filter = CollectionFilter(query, preferences: preferences)
        let visible = filter.filter(rows, in: library, display: display)
        guard sortByTitle else { return visible.first }
        return visible.min { $0.title.localizedStandardCompare($1.title) == .orderedAscending }
    }
}
