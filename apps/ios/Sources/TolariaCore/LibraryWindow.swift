import Foundation

struct NoteDay {
    let date: Date?
    let notes: [Note]
    let count: Int

    init(date: Date?, notes: [Note], count: Int? = nil) {
        self.date = date
        self.notes = notes
        self.count = count ?? notes.count
    }
}

/// Bound the number of row identities SwiftUI observes during the first presentation.
/// A new slice is requested only when the old boundary reaches the visible list.
struct LibraryWindow {
    private(set) var limit = 48

    // The library supplies newest-first rows. Grouping the whole vault here
    // would calculate thousands of calendar dates before drawing the first row.
    func visibleDays(_ newestFirst: [Note], by day: (Note) -> Date) -> [NoteDay] {
        let groups = Dictionary(grouping: newestFirst.prefix(limit), by: day)
        return groups.keys.sorted(by: >).map { NoteDay(date: $0, notes: groups[$0] ?? []) }
    }

    func visible(_ groups: [NoteDay]) -> [NoteDay] {
        var remaining = limit
        var rows: [NoteDay] = []
        for group in groups {
            guard remaining > 0 else { break }
            let notes = Array(group.notes.prefix(remaining))
            if !notes.isEmpty { rows.append(NoteDay(date: group.date, notes: notes, count: group.count)) }
            remaining -= notes.count
        }
        return rows
    }

    mutating func reveal(after count: Int) {
        guard count == limit else { return }
        limit += 96
    }
}
