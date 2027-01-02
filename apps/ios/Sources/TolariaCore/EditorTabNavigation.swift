import Foundation

extension MarkdownSelection {
    /// Let the system handle Tab unless every selected line is a rendered list item.
    /// The existing toolbar edit carries child rows and keeps the caret in the item.
    func listTab(backwards: Bool, tokens: [MarkdownToken]) -> MarkdownEdit? {
        let source = content.base as NSString
        let span = source.lineRange(for: range)
        guard span.length > 0, !MarkdownBlocks.endsInLiteral(before) else { return nil }
        let starts = Set(tokens.compactMap { $0.listMarkerOffset(in: span) })
        var offset = span.location
        while offset < NSMaxRange(span) {
            let line = source.lineRange(for: NSRange(location: offset, length: 0))
            let prefix = source.substring(with: line).prefix { $0 == " " || $0 == "\t" }
            guard starts.contains(offset + prefix.utf16.count), !backwards || !prefix.isEmpty else { return nil }
            offset = NSMaxRange(line)
        }
        let action: MarkdownAction = backwards ? .outdent : .indent
        return action.toolbarEdit(in: content.base, selection: range)
    }
}

private extension MarkdownToken {
    func listMarkerOffset(in span: NSRange) -> Int? {
        guard NSLocationInRange(range.location, span) else { return nil }
        switch kind {
        case .marker, .task: return range.location
        default: return nil
        }
    }
}

extension MarkdownTable {
    /// Header and body share one row-major focus order. At either edge UIKit can
    /// continue its normal focus traversal without modifying the table.
    func tab(from cell: Position, backwards: Bool) -> Position? {
        guard (0..<rowCount).contains(cell.row), (0..<columnCount).contains(cell.column) else { return nil }
        let destination = cell.row * columnCount + cell.column + (backwards ? -1 : 1)
        guard (0..<(rowCount * columnCount)).contains(destination) else { return nil }
        return Position(row: destination / columnCount, column: destination % columnCount)
    }
}
