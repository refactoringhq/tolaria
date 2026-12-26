import XCTest
@testable import TolariaCore

final class TableSearchTests: XCTestCase {
    private let shopping = "| Name | Qty |\n| :--- | ---: |\n| T-shirt | 2 |"
    private let styled = "🍇\r\n  | **One** | [Two](hidden) |\r\n  | :----- | ---: |\r\n  | A \\| B<br />C | Two |"

    func testReplaceAllExcludesTheDividerAndPreservesAlignment() throws {
        let find = NoteTextSearch(shopping, query: "-", rich: true)
        XCTAssertEqual(find.ranges.count, 1)
        let edit = try XCTUnwrap(find.replacement(in: shopping, at: nil, value: " "))
        let saved = edit.applying(to: shopping)
        XCTAssertEqual(saved, shopping.replacingOccurrences(of: "T-shirt", with: "T shirt"))
        let table = try XCTUnwrap(MarkdownBlocks(saved).tables.first)
        XCTAssertEqual(table.alignments, [.left, .right])
        XCTAssertEqual(table[1, 0], "T shirt")
        XCTAssertTrue(NoteTextSearch(shopping, query: "Name.*Qty", regex: true, rich: true).ranges.isEmpty)
        XCTAssertEqual(NoteTextSearch(shopping, query: "-").ranges.count, 7)
        XCTAssertEqual(NoteTextSearch(shopping, query: "|").ranges.count, 9)
    }

    func testCellAnchorsAndCapturesPreserveMarkupIndentationAndLineEndings() throws {
        let find = NoteTextSearch(styled, query: #"^(Tw)o$"#, regex: true, rich: true)
        XCTAssertEqual(find.ranges.count, 2)
        let edit = try XCTUnwrap(find.replacement(in: styled, at: nil, value: "$1ice"))
        XCTAssertEqual(edit.applying(to: styled), styled.replacingOccurrences(of: "Two", with: "Twice"))
        XCTAssertTrue(NoteTextSearch(styled, query: "hidden", rich: true).ranges.isEmpty)
        XCTAssertEqual(NoteTextSearch(styled, query: "^One$", regex: true, rich: true).ranges.count, 1)
        XCTAssertEqual(NoteTextSearch(styled, query: "^C$", regex: true, rich: true).ranges.count, 1)
        XCTAssertTrue(NoteTextSearch(styled, query: #"One[\s\S]+Two"#, regex: true, rich: true).ranges.isEmpty)
    }

    func testEscapedPipesAreSearchableData() throws {
        let find = NoteTextSearch(styled, query: "|", rich: true)
        XCTAssertEqual(find.ranges.count, 1)
        let change = try XCTUnwrap(find.replacement(in: styled, at: 0, value: "or"))
        XCTAssertEqual(change.applying(to: styled), styled.replacingOccurrences(of: "\\|", with: "or"))
        let whole = NoteTextSearch(styled, query: "A | B", rich: true)
        let edit = try XCTUnwrap(whole.replacement(in: styled, at: nil, value: "Else"))
        XCTAssertEqual(edit.applying(to: styled), styled.replacingOccurrences(of: "A \\| B", with: "Else"))
    }

    func testMultiLineAndPipeTemplatesAreEncodedInsideCellsOnly() throws {
        let text = shopping + "\n\nT-shirt"
        let find = NoteTextSearch(text, query: "T-shirt", rich: true)
        let change = try XCTUnwrap(find.replacement(in: text, at: nil, value: "A|B\r\nC"))
        let saved = change.applying(to: text)
        XCTAssertEqual(saved, shopping.replacingOccurrences(of: "T-shirt", with: "A\\|B<br>C") + "\n\nA|B\r\nC")
        let table = try XCTUnwrap(MarkdownBlocks(saved).tables.first)
        XCTAssertEqual(table[1, 0], "A|B\nC")
    }

    func testNoPartialCommitWhenReplacementWouldChangeTableShape() {
        let text = "X\n\nA|B\n---|---\nX|Y"
        let find = NoteTextSearch(text, query: "X", rich: true)
        XCTAssertEqual(find.ranges.count, 2)
        for template in ["", "\\", "\\|"] {
            XCTAssertNil(find.replacement(in: text, at: 1, value: template))
            XCTAssertNil(find.replacement(in: text, at: nil, value: template))
            XCTAssertNotNil(find.replacement(in: text, at: 0, value: template))
        }
        let header = NoteTextSearch(shopping, query: "Name|Qty", regex: true, rich: true)
        XCTAssertNil(header.replacement(in: shopping, at: nil, value: ""))
    }

    func testSyntaxFromAnotherColumnCannotHideACell() {
        let table = "| **One | Two** |\n| --- | --- |\n| ![A | B](path) |"
        for text in ["One", "Two", "A", "B"] {
            XCTAssertEqual(NoteTextSearch(table, query: text, matchCase: true, rich: true).ranges.count, 1, text)
        }
    }

    func testChangingOneCellCannotMoveOrConsumeADelimiter() {
        let text = "A|B\n---|---\nX|Y"
        let find = NoteTextSearch(text, query: "X", rich: true)
        XCTAssertNil(find.replacement(in: text, at: 0, value: "\\|\\"))
        let second = "|A|B|\n|---|---|\n|X|Y|"
        let end = NoteTextSearch(second, query: "Y", rich: true)
        XCTAssertNil(end.replacement(in: second, at: nil, value: "\\"))
        let third = text.replacingOccurrences(of: "X|Y", with: "\\X\\|abc\\X|Y")
        let all = NoteTextSearch(third, query: "X", rich: true)
        XCTAssertNil(all.replacement(in: third, at: nil, value: ""))
    }

    func testSoftBreaksInsideLabelsDoNotExposeHiddenDestinations() {
        let text = "| [A<br>B](secret) | ![A<br>B](photo.png) |\n|---|---|"
        for query in ["secret", "photo.png", "<br>"] {
            let rich = NoteTextSearch(text, query: query, rich: true)
            XCTAssertTrue(rich.ranges.isEmpty, query)
            XCTAssertNil(rich.replacement(in: text, at: nil, value: "erase"))
            XCTAssertFalse(NoteTextSearch(text, query: query).ranges.isEmpty)
        }
        XCTAssertEqual(NoteTextSearch(text, query: "^B$", regex: true, rich: true).ranges.count, 1)
    }

    func testEvenBackslashesBeforeTheDelimiterAreLiteral() {
        let text = "A|B\n---|---\nX\\\\|Y"
        XCTAssertEqual(NoteTextSearch(text, query: "\\", rich: true).ranges.count, 2)
        XCTAssertTrue(NoteTextSearch(text, query: "|", rich: true).ranges.isEmpty)
    }

    func testSoftBreakWhitespaceAndMathAtTheCellEdge() {
        let text = "| $x$ | y<br\u{00a0}/>z |\n| --- | --- |"
        XCTAssertTrue(NoteTextSearch(text, query: "x", rich: true).ranges.isEmpty)
        XCTAssertEqual(NoteTextSearch(text, query: "x").ranges.count, 1)
        for query in ["^y$", "^z$"] {
            XCTAssertEqual(NoteTextSearch(text, query: query, regex: true, rich: true).ranges.count, 1, query)
        }
        XCTAssertTrue(NoteTextSearch(text, query: "$", rich: true).ranges.isEmpty)
        XCTAssertTrue(NoteTextSearch(text, query: "br", rich: true).ranges.isEmpty)
    }

    func testCodeFencesAndUnrecognizedTablesKeepLiteralPipes() {
        let code = "~~~\n" + shopping + "\n~~~"
        XCTAssertEqual(NoteTextSearch(code, query: "|", rich: true).ranges.count, 9)
        let ragged = shopping + "\n| I | II | III |"
        XCTAssertEqual(NoteTextSearch(ragged, query: "|", rich: true).ranges.count, 13)
    }
}
