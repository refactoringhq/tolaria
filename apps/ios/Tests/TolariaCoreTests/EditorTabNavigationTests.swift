import XCTest
@testable import TolariaCore

final class EditorTabNavigationTests: XCTestCase {
    private typealias Cell = MarkdownTable.Position

    func testListTabMatchesToolbarAndShiftTabRestoresSubtreeAndCaret() throws {
        for marker in ["- ", "* ", "+ ", "7. ", "2) ", "- [ ] ", "- [x] "] {
            let item = marker + "Papier 🪶"
            let tail = "\r\n  - Child\r\n    details\r\n- Sibling"
            let original = item + tail
            let cursor = NSRange(location: item.utf16.count, length: 0)
            let indent = try XCTUnwrap(tab(original, at: cursor))
            XCTAssertEqual(indent, MarkdownAction.indent.toolbarEdit(in: original, selection: cursor))
            let nested = indent.applying(to: original)
            XCTAssertEqual(nested, "  " + item + "\r\n    - Child\r\n      details\r\n- Sibling")
            let reverse = try XCTUnwrap(tab(nested, at: indent.selection, backwards: true))
            XCTAssertEqual(Data(reverse.applying(to: nested).utf8), Data(original.utf8))
            XCTAssertEqual(reverse.selection, cursor)
        }
    }

    func testPartiallySelectedSubtreeMovesUnselectedChildrenAndKeepsSelection() throws {
        for marker in ["- ", "-\t", "1.\t", "3)\t", "+\t[x]\t"] {
            let selected = marker + "Parent\n  - First"
            let source = selected + "\n  - Second\n    Detail\n- Other"
            let range = NSRange(location: 0, length: selected.utf16.count)
            let edit = try XCTUnwrap(tab(source, at: range))
            let nested = edit.applying(to: source)
            let shifted = "  " + marker + "Parent\n    - First"
            XCTAssertEqual(nested, shifted + "\n    - Second\n      Detail\n- Other")
            XCTAssertEqual((nested as NSString).substring(with: edit.selection), shifted)
            XCTAssertEqual(edit, MarkdownAction.indent.toolbarEdit(in: source, selection: range))
            let reverse = try XCTUnwrap(tab(nested, at: edit.selection, backwards: true))
            XCTAssertEqual(Data(reverse.applying(to: nested).utf8), Data(source.utf8))
            XCTAssertEqual(reverse.selection, range)
        }
    }

    func testBlankLinesBeforeNestedSiblingsArePreservedByteForByte() throws {
        let start = "- Prior\n"
        let selected = "- Parent\n  - First"
        let shifted = "  - Parent\n    - First"
        let range = NSRange(location: start.utf16.count, length: selected.utf16.count)
        for gap in ["\n", " \t\r\n  \n", "\r\n\t\r\n"] {
            let source = start + selected + "\n" + gap + "  - Second\n- Next"
            let expected = start + shifted + "\n" + gap + "    - Second\n- Next"
            let edit = try XCTUnwrap(tab(source, at: range))
            let nested = edit.applying(to: source)
            XCTAssertEqual(Data(nested.utf8), Data(expected.utf8))
            XCTAssertEqual((nested as NSString).substring(with: edit.selection), shifted)
            let reverse = try XCTUnwrap(tab(nested, at: edit.selection, backwards: true))
            XCTAssertEqual(Data(reverse.applying(to: nested).utf8), Data(source.utf8))
            XCTAssertEqual(reverse.selection, range)
        }
    }

    func testBlankGapEndsSubtreeAtUnrelatedTextOrSameLevelItem() throws {
        let parent = "- Parent\n  - First"
        let range = NSRange(location: 0, length: parent.utf16.count)
        for next in ["  Separate paragraph\n  - Another", "- Peer\n  - Its child", "Paragraph", ""] {
            let rest = "\n \t\r\n" + next
            let source = parent + rest
            let edit = try XCTUnwrap(tab(source, at: range))
            XCTAssertEqual(edit.applying(to: source), "  - Parent\n    - First" + rest)
            XCTAssertEqual(NSMaxRange(edit.range), parent.utf16.count + 1)
        }
    }

    func testTabSeparatedChildCarriesOnlyItsOwnDescendants() throws {
        let start = "- Parent\r\n"
        let child = "\t-\tFirst"
        let end = "\r\n\t\t1.\tDetail\r\n\t-\tSecond"
        let source = start + child + end
        let cursor = NSRange(location: (start + child).utf16.count, length: 0)
        let edit = try XCTUnwrap(tab(source, at: cursor))
        let nested = edit.applying(to: source)
        XCTAssertEqual(nested, start + "  " + child + "\r\n  \t\t1.\tDetail\r\n\t-\tSecond")
        let reverse = try XCTUnwrap(tab(nested, at: edit.selection, backwards: true))
        XCTAssertEqual(Data(reverse.applying(to: nested).utf8), Data(source.utf8))
        XCTAssertEqual(reverse.selection, cursor)
    }

    func testMultilineListSelectionLeavesSurroundingTextIntact() throws {
        let span = "- One\n2. Two\n- [ ] Three"
        let original = "Before\n" + span + "\nAfter"
        let range = (original as NSString).range(of: span)
        let change = try XCTUnwrap(tab(original, at: range))
        let nested = change.applying(to: original)
        XCTAssertEqual(nested, "Before\n  - One\n  2. Two\n  - [ ] Three\nAfter")
        let reverse = try XCTUnwrap(tab(nested, at: change.selection, backwards: true))
        XCTAssertEqual(reverse.applying(to: nested), original)
    }

    func testTabFallsThroughForTextLiteralsMixedSelectionsAndTopLevelOutdent() {
        for source in ["text", "  prose", "# Heading", "> quote", "- - -", "   ", ""] {
            XCTAssertNil(tab(source, at: NSRange(location: source.utf16.count, length: 0)))
        }
        for source in ["```md\n- Text\n```", "$$\n- Text\n$$", "<pre>\n- Text\n</pre>"] {
            XCTAssertNil(tab(source, at: (source as NSString).range(of: "Text")))
        }
        let mixed = "- First\nplain\n- Second"
        XCTAssertNil(tab(mixed, at: NSRange(location: 0, length: mixed.utf16.count)))
        XCTAssertNil(tab("- Top", at: NSRange(location: 5, length: 0), backwards: true))
        XCTAssertNil(tab("- Top\n", at: NSRange(location: 6, length: 0)))
    }

    func testTableTabMovesAcrossRowsWithoutChangingDataOrAddingRows() throws {
        let source = "| Place | Time |\r\n| :--- | ---: |\r\n| A | B |\r\n| C | D |\r\n"
        let blocks = MarkdownBlocks(source)
        let table = try XCTUnwrap(blocks.tables.first)
        let cells = (0...2).flatMap { row in (0...1).map { Cell(row: row, column: $0) } }
        for (start, end) in zip(cells, cells.dropFirst()) {
            XCTAssertEqual(table.tab(from: start, backwards: false), end)
            XCTAssertEqual(table.tab(from: end, backwards: true), start)
        }
        XCTAssertNil(table.tab(from: Cell(row: 0, column: 0), backwards: true))
        XCTAssertNil(table.tab(from: Cell(row: 2, column: 1), backwards: false))
        XCTAssertNil(table.tab(from: Cell(row: 0, column: 2), backwards: true))
        XCTAssertNil(table.tab(from: Cell(row: -1, column: 1), backwards: false))
        XCTAssertEqual(table.rowCount, 3)
        XCTAssertEqual(table.columnCount, 2)
        XCTAssertEqual(table[2, 1], "D")
    }

    private func tab(_ source: String, at range: NSRange, backwards: Bool = false) -> MarkdownEdit? {
        MarkdownSelection(range, in: source)?.listTab(backwards: backwards, tokens: MarkdownSyntax.tokens(in: source))
    }
}
