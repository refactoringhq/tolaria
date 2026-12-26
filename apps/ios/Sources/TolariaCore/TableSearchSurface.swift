import Foundation

/// In rich Find each cell is its own text block. Mask separators with line
/// breaks of the same UTF-16 length before looking for inline styles or images.
struct TableSearchSurface {
    private let layout: TableLayout
    let text: String
    var positions: IndexSet { layout.positions }
    private var escapes = IndexSet()
    private var breaks = IndexSet()

    init(_ source: String, rich: Bool) {
        layout = TableLayout(source, rich: rich)
        guard !layout.positions.isEmpty else {
            text = source
            return
        }
        let visible = NSMutableString(string: source)
        // Inline math uses trailing whitespace to recognize its closing marker.
        let file = source as NSString
        let separators = layout.hidden.filter { ![9, 32].contains(file.character(at: $0)) }
        Self.mask(IndexSet(separators), in: visible)
        text = visible as String
        collectEscapes()
    }

    private mutating func collectEscapes() {
        let pattern = try? NSRegularExpression(pattern: #"(?i)\\\||<br[^\S\r\n]*/?>"#)
        let full = NSRange(location: 0, length: text.utf16.count)
        let matches = pattern?.matches(in: text, range: full) ?? []
        for match in matches where positions.contains(match.range.location) {
            if match.range.length == 2 {
                escapes.insert(match.range.location)
            } else {
                breaks.insert(integersIn: match.range.location..<NSMaxRange(match.range))
            }
        }
    }

    // A soft break in a link label must not interfere with recognition of
    // the link or image. Split it only after the destination is protected.
    func maskBreaks(in visible: NSMutableString) {
        Self.mask(breaks.union(layout.hidden), in: visible)
    }

    private static func mask(_ indices: IndexSet, in visible: NSMutableString) {
        for span in indices.rangeView {
            visible.replaceCharacters(in: NSRange(span), with: String(repeating: "\n", count: span.count))
        }
    }

    func addingEscapes(to gaps: [NSRange]) -> [NSRange] {
        guard !escapes.isEmpty else { return gaps }
        var slashes = escapes
        for gap in gaps { slashes.remove(integersIn: gap.location..<NSMaxRange(gap)) }
        let extra = slashes.map { NSRange(location: $0, length: 1) }
        return (gaps + extra).sorted { $0.location < $1.location }
    }

    func start(includingEscapeAt position: Int) -> Int {
        position > 0 && escapes.contains(position - 1) ? position - 1 : position
    }

    func isEscape(_ gap: NSRange) -> Bool {
        gap.length == 1 && escapes.contains(gap.location)
    }

    func encoded(_ inserted: String, at position: Int) -> String {
        guard positions.contains(position) else { return inserted }
        let escaped = inserted.replacingOccurrences(of: "|", with: "\\|")
        return escaped.split(omittingEmptySubsequences: false, whereSeparator: \.isNewline).joined(separator: "<br>")
    }

    func checked(_ edit: MarkdownEdit, in source: String, changes: [MarkdownEdit]) -> MarkdownEdit? {
        guard !positions.isEmpty else { return edit }
        let updated = TableLayout(edit.applying(to: source), rich: true)
        return layout.preservesBorders(in: updated, changes: changes) ? edit : nil
    }
}

private struct TableLayout {
    private struct Shape: Equatable {
        let rows: Int
        let alignment: [MarkdownTable.Alignment]
    }

    private var shapes = [Shape]()
    private var borders = [Int]()
    private(set) var positions = IndexSet()
    private(set) var hidden = IndexSet()

    init(_ source: String, rich: Bool) {
        guard rich, source.contains("|"), source.contains("---") else { return }
        for table in MarkdownBlocks(source).tables {
            shapes.append(Shape(rows: table.rowCount, alignment: table.alignments))
            let span = table.range.location..<NSMaxRange(table.range)
            positions.insert(integersIn: span)
            hidden.insert(integersIn: span)
            for cell in table.contentRanges where cell.length > 0 {
                hidden.remove(integersIn: cell.location..<NSMaxRange(cell))
            }
        }
        let file = source as NSString
        borders = hidden.filter { file.character(at: $0) == 124 }
    }

    // Shape alone cannot distinguish an escaped divider from an unwanted
    // new column. Every original pipe must remain structural at its new offset.
    func preservesBorders(in updated: TableLayout, changes: [MarkdownEdit]) -> Bool {
        guard shapes == updated.shapes else { return false }
        var pending = changes[...]
        var offset = 0
        let expected = borders.map { border in
            while let edit = pending.last, NSMaxRange(edit.range) <= border {
                offset += edit.replacement.utf16.count - edit.range.length
                pending.removeLast()
            }
            return border + offset
        }
        return expected == updated.borders
    }
}
