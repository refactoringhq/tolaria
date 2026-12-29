import Foundation

struct MarkdownTable: Identifiable {
    enum Alignment: String, CaseIterable {
        case natural = "---", left = ":---", center = ":---:", right = "---:"

        init?(_ source: String) {
            let dashes = source.dropFirst(source.hasPrefix(":") ? 1 : 0).dropLast(source.hasSuffix(":") ? 1 : 0)
            guard dashes.count >= 3, dashes.allSatisfy({ $0 == "-" }) else { return nil }
            let start = source.hasPrefix(":")
            if source.hasSuffix(":") {
                self = start ? .center : .right
            } else {
                self = start ? .left : .natural
            }
        }
    }

    struct Position: Hashable {
        let row: Int
        let column: Int
    }

    let id = UUID()
    let range: NSRange
    private let first: BlockLine
    private var rows: [MarkdownTableRow]
    private var divider: MarkdownTableRow
    var alignments: [Alignment]
    var rowCount: Int { rows.count }
    var columnCount: Int { alignments.count }
    var title: String { rows[0].cells.map(\.value).joined(separator: " · ") }

    static func read(_ lines: [BlockLine], at index: Int) -> (table: Self?, next: Int)? {
        guard index + 1 < lines.count, let header = MarkdownTableRow(line: lines[index]),
              let divider = MarkdownTableRow(line: lines[index + 1]) else { return nil }
        let width = header.cells.count
        guard divider.cells.count == width, header.cells.contains(where: { !$0.value.isEmpty }) else { return nil }
        let alignments = divider.cells.compactMap { Alignment($0.value) }
        guard alignments.count == width else { return nil }
        var rows = [header]
        var cursor = index + 2
        while cursor < lines.count, let row = MarkdownTableRow(line: lines[cursor]) {
            rows.append(row)
            cursor += 1
        }
        // A ragged row may contain unsupported syntax. Never normalize away data.
        guard rows.allSatisfy({ $0.cells.count == width }) else { return (nil, cursor) }
        let range = lines[index].range(through: lines[cursor - 1])
        let table = Self(range: range, first: lines[index], rows: rows, divider: divider, alignments: alignments)
        return (table, cursor)
    }

    subscript(row: Int, column: Int) -> String {
        get {
            guard valid(row: row, column: column) else { return "" }
            return rows[row].cells[column].value
        }
        set {
            guard valid(row: row, column: column) else { return }
            rows[row].cells[column].value = newValue
        }
    }

    private func valid(row: Int, column: Int) -> Bool {
        rows.indices.contains(row) && alignments.indices.contains(column)
    }

    mutating func insertRow(at row: Int) {
        guard (1...rowCount).contains(row) else { return }
        rows.insert(MarkdownTableRow(line: first, width: columnCount), at: row)
    }

    mutating func removeRow(at row: Int) {
        guard row > 0, rows.indices.contains(row) else { return }
        rows.remove(at: row)
    }

    mutating func insertColumn(at column: Int) {
        guard (0...columnCount).contains(column) else { return }
        for row in rows.indices { rows[row].cells.insert(MarkdownTableCell(), at: column) }
        divider.cells.insert(MarkdownTableCell(" --- "), at: column)
        alignments.insert(.natural, at: column)
    }

    mutating func removeColumn(at column: Int) {
        guard columnCount > 2, alignments.indices.contains(column) else { return }
        for row in rows.indices { rows[row].cells.remove(at: column) }
        divider.cells.remove(at: column)
        alignments.remove(at: column)
    }

    /// Convert a TextKit offset to the corresponding header or body cell.
    func position(at index: Int) -> Position {
        var start = range.location
        for (line, row) in physicalRows.enumerated() {
            let end = start + row.source.utf16.count + row.ending.utf16.count
            if index < end {
                return Position(row: max(0, line - 1), column: row.column(at: index - start))
            }
            start = end
        }
        return Position(row: rowCount - 1, column: columnCount - 1)
    }

    private var physicalRows: [MarkdownTableRow] {
        var separators = divider
        for index in alignments.indices {
            let existing = Alignment(separators.cells[index].value)
            if alignments[index] != existing { separators.cells[index].value = alignments[index].rawValue }
        }
        return [rows[0], separators] + rows.dropFirst()
    }

    /// UTF-16 ranges for editable text in a parsed table, excluding the alignment row.
    var contentRanges: [NSRange] {
        var offset = range.location
        var spans = [NSRange]()
        for (index, row) in physicalRows.enumerated() {
            if index != 1 { spans += row.contentRanges(startingAt: offset) }
            offset += row.source.utf16.count + row.ending.utf16.count
        }
        return spans
    }

    var rendered: String? {
        // The parser trims horizontal whitespace before checking for a nonempty heading.
        let hasHeader = rows[0].cells.contains { !$0.value.trimmingCharacters(in: .whitespaces).isEmpty }
        guard hasHeader, alignments.count == divider.cells.count else { return nil }
        let lines = physicalRows
        var output = ""
        for (index, line) in lines.enumerated() {
            output += line.source
            if index + 1 < lines.count { output += line.ending.isEmpty ? first.ending : line.ending }
        }
        return output
    }
}

enum TableOperation: CaseIterable {
    case insertAbove, insertBelow, insertLeft, insertRight, removeRow, removeColumn

    static func available(for cell: MarkdownTable.Position, in table: MarkdownTable) -> [Self] {
        allCases.filter { action in
            switch action {
            case .removeColumn: return table.columnCount > 2
            case .insertAbove, .removeRow: return cell.row > 0
            default: return true
            }
        }
    }

    @discardableResult
    func perform(on table: inout MarkdownTable, at cell: MarkdownTable.Position) -> MarkdownTable.Position {
        var row = cell.row
        var column = cell.column
        switch self {
        case .insertAbove: table.insertRow(at: row)
        case .insertBelow:
            row += 1
            table.insertRow(at: row)
        case .insertLeft: table.insertColumn(at: column)
        case .insertRight:
            column += 1
            table.insertColumn(at: column)
        case .removeRow: table.removeRow(at: row)
        case .removeColumn: table.removeColumn(at: column)
        }
        let targetRow = min(max(0, row), table.rowCount - 1)
        let targetColumn = min(max(0, column), table.columnCount - 1)
        return MarkdownTable.Position(row: targetRow, column: targetColumn)
    }
}
