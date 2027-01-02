import Foundation

enum SwipeChoice: Equatable {
    case favorite, unfavorite, delete, organize, archive, restore
}

/// A deliberate full drag is measured from touch down, even with the tray open.
struct NoteSwipe {
    enum End { case close, reveal, apply }
    enum Edge { case leading, trailing }

    let width: CGFloat
    var rtl = false
    var open = false
    var edge: Edge = .trailing
    var tablet = false

    func trailingAction(inbox: Bool, archived: Bool) -> SwipeChoice {
        if !tablet && inbox { return .organize }
        return archived ? .restore : .archive
    }

    static func edge(for translation: CGFloat, rtl: Bool, tablet: Bool) -> Edge {
        guard tablet else { return .trailing }
        return (rtl ? -translation : translation) > 0 ? .leading : .trailing
    }

    private var twoActions: Bool { tablet || edge == .leading }

    var tray: CGFloat {
        twoActions ? min(width, 138) : min(240, max(132, width * 0.62))
    }

    private var revealThreshold: CGFloat {
        if open { return tray * 0.55 }
        return twoActions ? 34 : 54
    }

    func accepts(horizontal: CGFloat, vertical: CGFloat) -> Bool {
        width > 0 && abs(horizontal) > abs(vertical) * 1.25 && (open || distance(horizontal) > 0)
    }

    func reveal(_ translation: CGFloat) -> CGFloat {
        min(width, max(0, (open ? tray : 0) + distance(translation)))
    }

    func armed(_ translation: CGFloat) -> Bool {
        let threshold = twoActions ? max(tray + 24, width * 0.66) : width * 0.68
        return width > 0 && distance(translation) >= threshold
    }

    func finish(_ translation: CGFloat, cancelled: Bool = false) -> End {
        if cancelled { return open ? .reveal : .close }
        if armed(translation) { return .apply }
        return reveal(translation) >= revealThreshold ? .reveal : .close
    }

    private func distance(_ translation: CGFloat) -> CGFloat {
        let logical = rtl ? -translation : translation
        return edge == .leading ? logical : -logical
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
