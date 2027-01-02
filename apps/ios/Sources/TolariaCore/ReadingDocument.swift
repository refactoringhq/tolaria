import Foundation

/// A display revision always retains the exact original bytes, including the header and mixed endings.
struct ReadingDocument {
    let source: String
    let rows: [ReadingRow]
    private let lines: [BlockLine]
    private let prefix: Int

    init(source: String) {
        let parsed = MarkdownDocument(source)
        self.source = source
        prefix = source.utf16.count - parsed.body.utf16.count
        lines = BlockLine.lines(parsed.body)
        rows = parsed.unclosed ? [] : ReadingRows.parse(lines)
    }

    func matches(_ text: String) -> Bool { source.utf8.elementsEqual(text.utf8) }

    func toggle(line: Int) -> ReadingChange? {
        guard let row = rows.first(where: { $0.line == line }),
              case .task(let checked, let marker) = row.kind else { return nil }
        let range = NSRange(location: prefix + marker, length: 1)
        return ReadingChange(source: source, range: range, value: checked ? " " : "x", checked: !checked)
    }

    func replace(_ equation: ReadingEquation, with content: String) -> ReadingChange? {
        guard !content.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              !content.contains(where: \.isNewline), equation.accepts(content),
              rows.contains(where: { row in row.inline.contains { $0.equation == equation } }) else { return nil }
        let range = NSRange(location: prefix + equation.range.location, length: equation.range.length)
        return ReadingChange(source: source, range: range, value: content, checked: nil)
    }

    func offset(in table: MarkdownTable, at cell: MarkdownTable.Position) -> Int? {
        let (row, column) = (cell.row, cell.column)
        guard (0..<table.rowCount).contains(row), (0..<table.columnCount).contains(column),
              let first = rows.first(where: { $0.start == table.range.location }) else { return nil }
        let index = first.line + (row == 0 ? 0 : row + 1)
        guard lines.indices.contains(index), let cells = MarkdownTableRow(line: lines[index]) else { return nil }
        let line = lines[index]
        let origin = line.offset + line.indent.utf16.count + (line.body.hasPrefix("|") ? 1 : 0)
        return cells.cells.prefix(column).reduce(origin) { $0 + $1.source.utf16.count + 1 }
    }
}

struct ReadingChange {
    fileprivate let source: String
    fileprivate let range: NSRange
    fileprivate let value: String
    let checked: Bool?

    func applied(to current: String, writable: Bool) -> String? {
        guard writable, source.utf8.elementsEqual(current.utf8),
              let span = Range(range, in: current) else { return nil }
        return current.replacingCharacters(in: span, with: value)
    }
}

/// Mobile uses two spaces per level and treats each tab as one level.
/// Keep the measured indentation separate from the three repeating bullet shapes.
struct MarkdownListIndent {
    enum Bullet: String, CaseIterable {
        case disc = "•"
        case ring = "◦"
        case square = "▪"
    }

    let columns: Int

    init(_ line: String) {
        let whitespace = line.prefix { $0 == " " || $0 == "\t" }
        columns = whitespace.reduce(0) { $0 + ($1 == "\t" ? 2 : 1) }
    }

    var bullet: Bullet {
        let depth = min(columns / 2, 3)
        return Bullet.allCases[depth % Bullet.allCases.count]
    }
}

struct ReadingRow: Identifiable {
    enum Kind {
        case paragraph, heading(Int), list(String), quote, task(Bool, Int), rule, literal
        case table(MarkdownTable), block(MarkdownSourceBlock)
    }

    let line: Int
    let start: Int
    let kind: Kind
    let text: String
    let indent: Int
    let inline: [ReadingInline]
    let callout: MarkdownCallout?
    var id: Int { line }

    init(_ line: Int, _ source: BlockLine, _ kind: Kind, _ text: String = "") {
        self.line = line
        self.kind = kind
        let marker: MarkdownCallout?
        if case .quote = kind {
            marker = MarkdownCallout(text, at: source.offset + source.raw.utf16.count - text.utf16.count)
        } else {
            marker = nil
        }
        callout = marker
        let text = marker.map { String(text.dropFirst($0.range.length).drop(while: \.isWhitespace)) } ?? text
        self.text = text
        indent = MarkdownListIndent(source.raw).columns
        switch kind {
        case .literal, .table, .block, .rule:
            start = source.offset
            inline = []
        default:
            start = source.offset + source.raw.utf16.count - text.utf16.count
            inline = ReadingInline.parse(text, offset: start)
        }
    }
}

/// The reader and jump navigator share block boundaries in the original body.
enum ReadingRows {
    static func parse(_ lines: [BlockLine]) -> [ReadingRow] {
        var rows = [ReadingRow]()
        var index = 0
        while index < lines.count, !Task.isCancelled {
            index = consume(lines, at: index, rows: &rows)
        }
        return rows
    }

    private static func consume(_ lines: [BlockLine], at index: Int, rows: inout [ReadingRow]) -> Int {
        let line = lines[index]
        if let end = literalEnd(line, in: lines, from: index) {
            rows.append(literal(lines[index..<end]))
            return end
        }
        if let fence = BlockFence(line) {
            return fenced(fence, lines: lines, from: index, rows: &rows)
        }
        if let span = MarkdownTable.read(lines, at: index), let table = span.table {
            rows.append(ReadingRow(index, line, .table(table)))
            return span.next
        }
        if !line.body.isEmpty { rows.append(prose(line, index: index)) }
        return index + 1
    }

    private static func literalEnd(_ line: BlockLine, in lines: [BlockLine], from index: Int) -> Int? {
        let body = line.body.lowercased()
        let tags = [("<!--", "-->"), ("<pre", "</pre>"), ("<details", "</details>"),
                    ("<script", "</script>"), ("<style", "</style>"), ("<table", "</table>")]
        guard let tag = tags.first(where: { body.hasPrefix($0.0) }) else { return nil }
        let end = lines[index...].firstIndex { $0.raw.lowercased().contains(tag.1) }
        return end.map { $0 + 1 } ?? lines.endIndex
    }

    private static func literal(_ lines: ArraySlice<BlockLine>) -> ReadingRow {
        let text = lines.map(\.raw).joined(separator: "\n")
        return ReadingRow(lines.startIndex, lines[lines.startIndex], .literal, text)
    }

    private static func fenced(
        _ fence: BlockFence, lines: [BlockLine], from index: Int, rows: inout [ReadingRow]
    ) -> Int {
        let end = fence.end(in: lines, after: index)
        guard end < lines.count, let block = MarkdownSourceBlock(fence: fence, lines: lines[index...end]) else {
            rows.append(literal(lines[index...]))
            return lines.endIndex
        }
        rows.append(ReadingRow(index, fence.line, .block(block)))
        return end + 1
    }

    private static func prose(_ line: BlockLine, index: Int) -> ReadingRow {
        let raw = line.raw as NSString
        let first = MarkdownSyntax.tokens(in: line.raw).first
        guard let token = first else { return ReadingRow(index, line, .paragraph, line.raw) }
        if case .rule = token.kind { return ReadingRow(index, line, .rule) }
        if case .heading(let level) = token.kind {
            return ReadingRow(index, line, .heading(level), raw.substring(with: token.content))
        }
        guard let kind = prefix(token, line: line) else { return ReadingRow(index, line, .paragraph, line.raw) }
        let rest = raw.substring(from: NSMaxRange(token.range))
        let text = String(rest.drop(while: \.isWhitespace))
        return ReadingRow(index, line, kind, text)
    }

    private static func prefix(_ token: MarkdownToken, line: BlockLine) -> ReadingRow.Kind? {
        switch token.kind {
        case .task(let checked): return .task(checked, line.offset + token.content.location)
        case .quote: return .quote
        case .marker:
            let label = (line.raw as NSString).substring(with: token.content)
            return .list(label.first?.isNumber == true ? label : MarkdownListIndent(line.raw).bullet.rawValue)
        default: return nil
        }
    }
}
