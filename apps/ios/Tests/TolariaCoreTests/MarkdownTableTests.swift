import Foundation
import XCTest
@testable import TolariaCore

final class MarkdownTableTests: XCTestCase {
    func testAddingAnEmptyOuterColumnKeepsUnborderedTablesReadable() throws {
        let text = "😀 | B\r\n---|---\r\n1 | 2"
        for column in [0, 2] {
            let blocks = MarkdownBlocks(text)
            var grid = try XCTUnwrap(blocks.tables.first)
            grid.insertColumn(at: column)
            let edit = try XCTUnwrap(blocks.edit(grid, in: text))
            let result = try XCTUnwrap(MarkdownBlocks(edit.replacement).tables.first)
            XCTAssertEqual(result.columnCount, 3)
            XCTAssertEqual(result.rowCount, 2)
            XCTAssertEqual(result[0, column], "")
            XCTAssertEqual(result[1, column], "")
            XCTAssertEqual(result[0, column == 0 ? 1 : 0], "😀")
            XCTAssertEqual(result[1, column == 0 ? 2 : 1], "2")
            XCTAssertEqual(result.contentRanges, grid.contentRanges)
            grid[1, column] = " "
            let blank = try XCTUnwrap(grid.rendered)
            XCTAssertEqual(MarkdownBlocks(blank).tables.first?.columnCount, 3)
            grid.removeColumn(at: column)
            XCTAssertEqual(grid.rendered, text)
        }
    }

    func testTableCellEditPreservesUnchangedCellsSpacingAndSurroundingUTF8() throws {
        let prefix = "A | B\n:---|---:\nold|first\n\n👩‍💻\r\n"
        let body = "  | Rule | Example  |\r\n  | :----- | :---: |\r\n  | One | A \\| B<br />C  |"
        let text = prefix + body + "\r\n\r\nTail"
        let blocks = MarkdownBlocks(text)
        XCTAssertEqual(blocks.tables.count, 2)
        var table = try XCTUnwrap(blocks.tables.last)
        XCTAssertEqual(table[1, 1], "A | B\nC")
        XCTAssertEqual(table.alignments, [.left, .center])
        XCTAssertNil(blocks.edit(table, in: text))
        table[1, 1] = "X | Y\nZ"
        let expected = text.replacingOccurrences(of: "A \\| B<br />C", with: "X \\| Y<br>Z")
        let updated = try XCTUnwrap(blocks.edit(table, in: text))
        XCTAssertEqual(updated.applying(to: text), expected)
        XCTAssertEqual(MarkdownBlocks(expected).tables.last?[1, 1], "X | Y\nZ")
    }

    func testRowColumnAndAlignmentCommandsOperateOnCurrentCell() throws {
        let text = "| A | B |\n| :--- | ---: |\n| 1 | 2 |"
        let blocks = MarkdownBlocks(text)
        var table = try XCTUnwrap(blocks.tables.first)
        table.insertColumn(at: 1)
        table[0, 1] = "X"
        table.alignments[1] = .center
        table.insertRow(at: 1)
        table[1, 1] = "New"
        XCTAssertEqual(table.columnCount, 3)
        XCTAssertEqual(table.rowCount, 3)
        let expected = "| A | X | B |\n| :--- | :---: | ---: |\n|  | New |  |\n| 1 |  | 2 |"
        XCTAssertEqual(blocks.edit(table, in: text)?.applying(to: text), expected)
        table.removeRow(at: 1)
        table.removeColumn(at: 1)
        table.removeRow(at: 0)
        table.removeColumn(at: 0)
        XCTAssertNil(blocks.edit(table, in: text))
    }

    func testTableScannerRejectsUnsupportedSyntaxAndSkipsFencedOrHTMLExamples() {
        let text = "A | B\n--- | ---\n1 | 2"
        for source in ["```md\n\(text)\n```", "    A | B\n    --- | ---",
                       "<!--\n\(text)\n-->", "<details>\n\(text)\n</details>",
                       "A | B\n--- | --", text + " | 3", "A | B\n--- | --- | ---"] {
            XCTAssertTrue(MarkdownBlocks(source).tables.isEmpty, source)
        }
    }

    func testOnlyWhitespaceCannotReplaceTheLastTableHeader() throws {
        let text = "| A |  |\n| :--- | ---: |\n|  | 2 |"
        let blocks = MarkdownBlocks(text)
        var grid = try XCTUnwrap(blocks.tables.first)
        grid[1, 0] = "Lamp"
        for blank in ["", "  ", "\t", "\u{00A0}"] {
            grid[0, 0] = blank
            XCTAssertNil(blocks.edit(grid, in: text))
        }
        grid[0, 0] = "Item"
        let edit = try XCTUnwrap(blocks.edit(grid, in: text))
        let saved = try XCTUnwrap(MarkdownBlocks(edit.replacement).tables.first)
        XCTAssertEqual(saved[0, 0], "Item")
        XCTAssertEqual(saved[1, 0], "Lamp")
        XCTAssertEqual(saved.alignments, [.left, .right])
    }

    func testHeaderOnlyAndStaleTableEditsAreSafe() throws {
        let text = "A | B\r\n--- | ---"
        let blocks = MarkdownBlocks(text)
        var table = try XCTUnwrap(blocks.tables.first)
        table.insertRow(at: 1)
        table[1, 0] = "中文"
        XCTAssertEqual(blocks.edit(table, in: text)?.applying(to: text), text + "\r\n| 中文 |  |")
        XCTAssertNil(blocks.edit(table, in: text + "x"))
        XCTAssertNil(MarkdownBlocks(text).edit(table, in: text))
    }

    func testInlineCommandsUseTheTouchedCellIncludingRichTextAndCRLF() throws {
        let text = "🍎\r\n| Key | Value |\r\n| --- | --- |\r\n| A \\| B | edit |"
        let table = try XCTUnwrap(MarkdownBlocks(text).tables.first)
        let offset = (text as NSString).range(of: "edit").location
        let cell = table.position(at: offset)
        XCTAssertEqual(cell, MarkdownTable.Position(row: 1, column: 1))
        var draft = table
        let next = TableOperation.insertLeft.perform(on: &draft, at: cell)
        XCTAssertEqual(next, cell)
        XCTAssertEqual(draft[1, 2], "edit")
        let row = TableOperation.insertBelow.perform(on: &draft, at: next)
        XCTAssertEqual(row, MarkdownTable.Position(row: 2, column: 1))
        XCTAssertEqual(draft.rowCount, 3)
        XCTAssertFalse(TableOperation.available(for: cell, in: table).contains(.removeColumn))
    }
}
