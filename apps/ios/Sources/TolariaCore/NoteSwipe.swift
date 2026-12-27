import Foundation

/// A deliberate full drag is measured from touch down, even with the tray open.
struct NoteSwipe {
    enum End { case close, reveal, apply }

    let width: CGFloat
    var rtl = false
    var open = false

    var tray: CGFloat { min(240, max(132, width * 0.62)) }

    func accepts(horizontal: CGFloat, vertical: CGFloat) -> Bool {
        width > 0 && abs(horizontal) > abs(vertical) * 1.25 && (open || distance(horizontal) > 0)
    }

    func reveal(_ translation: CGFloat) -> CGFloat {
        min(width, max(0, (open ? tray : 0) + distance(translation)))
    }

    func armed(_ translation: CGFloat) -> Bool {
        width > 0 && distance(translation) >= width * 0.68
    }

    func finish(_ translation: CGFloat, cancelled: Bool = false) -> End {
        if cancelled { return open ? .reveal : .close }
        if armed(translation) { return .apply }
        return reveal(translation) >= (open ? tray * 0.55 : 54) ? .reveal : .close
    }

    private func distance(_ translation: CGFloat) -> CGFloat {
        rtl ? translation : -translation
    }
}

/// Keep a noninteractive confirmation at the old location while the write proceeds.
/// It never participates in navigation, selection, counts or history.
struct SwipeReceipt: Identifiable {
    let id = UUID()
    let note: Note
    private let date: Date?
    private let section: Int
    private let row: Int

    init?(note: Note, days: [NoteDay]) {
        for (index, day) in days.enumerated() {
            if let position = day.notes.firstIndex(where: { $0.path == note.path }) {
                self.note = note
                date = day.date
                section = index
                row = position
                return
            }
        }
        return nil
    }

    func display(in days: [NoteDay]) -> [NoteDay] {
        guard !days.contains(where: { $0.notes.contains { $0.path == note.path } }) else { return days }
        var groups = days
        if let position = groups.firstIndex(where: { $0.date == date }) {
            let group = groups[position]
            var rows = group.notes
            rows.insert(note, at: min(row, rows.count))
            groups[position] = NoteDay(date: date, notes: rows, count: group.count)
        } else {
            groups.insert(NoteDay(date: date, notes: [note], count: 0), at: min(section, groups.count))
        }
        return groups
    }
}
