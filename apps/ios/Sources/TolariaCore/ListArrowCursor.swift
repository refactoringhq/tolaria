import Foundation

/// Navigate in the rendered order. The cursor is independent of the selected
/// note while Shift changes the list's bulk selection.
struct ListArrowCursor {
    enum Direction: Int { case previous = -1, next = 1 }

    struct Step {
        let path: String
        let index: Int
        let selection: Set<String>?

        func reveal(in window: inout LibraryWindow) {
            while index >= window.limit { window.reveal(after: window.limit) }
        }
    }

    private struct RangeSelection {
        let anchor: String
        let head: String
        let base: Set<String>
        let selected: Set<String>
    }

    private var range: RangeSelection?

    mutating func move(
        _ direction: Direction, in rows: [String], current: String?,
        selected: Set<String>? = nil, extending: Bool = false
    ) -> Step? {
        guard !rows.isEmpty else { return nil }
        let start = startingPoint(direction, rows: rows, current: current, selected: selected)
        let head = rows.firstIndex(of: start.head) ?? 0
        let index = min(rows.count - 1, max(0, head + direction.rawValue))
        let path = rows[index]
        if extending {
            let anchor = rows.firstIndex(of: start.anchor) ?? head
            let span = rows[min(anchor, index)...max(anchor, index)]
            let result = start.base.intersection(rows).union(span)
            range = RangeSelection(anchor: start.anchor, head: path, base: start.base, selected: result)
            return Step(path: path, index: index, selection: result)
        }
        range = nil
        return Step(path: path, index: index, selection: selected == nil ? nil : [path])
    }

    private func startingPoint(
        _ direction: Direction, rows: [String], current: String?, selected: Set<String>?
    ) -> RangeSelection {
        if let range, range.selected == selected, rows.contains(range.head), rows.contains(range.anchor) {
            return range
        }
        let marked = selected ?? []
        let edge = direction == .next ? rows.last(where: marked.contains) : rows.first(where: marked.contains)
        let start = edge ?? current.flatMap { rows.contains($0) ? $0 : nil } ?? rows[0]
        return RangeSelection(anchor: start, head: start, base: marked, selected: marked)
    }
}

extension EditorInput {
    static func idle(focused: Bool, marked: Bool, selection: NSRange) -> Bool {
        !focused && !marked && selection.length == 0
    }
}
