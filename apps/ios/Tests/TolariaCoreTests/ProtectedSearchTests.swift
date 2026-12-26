import XCTest
@testable import TolariaCore

final class ProtectedSearchTests: XCTestCase {
    private func replace(_ text: String, _ query: String, _ value: String, at index: Int? = nil) throws -> String {
        let find = NoteTextSearch(text, query: query, rich: true)
        let change = try XCTUnwrap(find.replacement(in: text, at: index, value: value))
        return change.applying(to: text)
    }

    func testReplaceAllIntroducesOneAliasPerChangedWikilinkAndLeavesExistingAliasesIntact() throws {
        let original = "Alpha [[Alpha Alpha]] [[Alpha|User Alpha]] and [[Alpha]]"
        let expected = "Beta [[Alpha Alpha|Beta Beta]] [[Alpha|User Beta]] and [[Alpha|Beta]]"
        let updated = try replace(original, "Alpha", "Beta")
        XCTAssertEqual(updated, expected)
        XCTAssertEqual(ReadingInline.parse(updated).compactMap(\.destination), ["Alpha Alpha", "Alpha", "Alpha"])
        XCTAssertTrue(NoteTextSearch(updated, query: "Alpha", rich: true).ranges.isEmpty)
        XCTAssertEqual(try replace(original, "Alpha", "Alpha"), original)
    }

    func testCurrentMatchRestoresCaretInsideNewAliasAndRawModeCanRetarget() throws {
        let original = "Read [[🍇 Alpha Plan]] now"
        let result = NoteTextSearch(original, query: "Alpha", rich: true)
        let edit = try XCTUnwrap(result.replacement(in: original, at: 0, value: "B"))
        let before = "Read [[🍇 Alpha Plan|🍇 B"
        XCTAssertEqual(edit.applying(to: original), before + " Plan]] now")
        XCTAssertEqual(edit.selection, NSRange(location: before.utf16.count, length: 0))
        let raw = NoteTextSearch(original, query: "Alpha")
        let change = try XCTUnwrap(raw.replacement(in: original, at: nil, value: "Beta"))
        XCTAssertEqual(change.applying(to: original), "Read [[🍇 Beta Plan]] now")
    }

    func testPartialAndWholeDeletionRespectTheLinkBoundaries() throws {
        let text = "Read [[Sun Map]] tonight"
        XCTAssertEqual(try replace(text, "Sun ", ""), "Read [[Sun Map|Map]] tonight")
        XCTAssertEqual(try replace(text, "Sun Map", ""), "Read  tonight")
        XCTAssertEqual(try replace("A [[xxx]] B", "x", ""), "A  B")
        XCTAssertEqual(try replace("A [[xxx]] B", "x", "", at: 1), "A [[xxx|xx]] B")
    }

    func testReplacementCanEnterAndLeaveTheMiddleOfAnUnaliasedLink() throws {
        let text = "Read [[Sun Map]] tonight"
        XCTAssertEqual(try replace(text, "Read Sun", "one"), "one[[Sun Map| Map]] tonight")
        XCTAssertEqual(try replace(text, "Map tonight", "one"), "Read [[Sun Map|Sun one]]")
        let span = "[[Red Sun]] and [[Sun Map]]"
        XCTAssertEqual(try replace(span, "Sun and Sun", "Moon"), "[[Red Sun|Red Moon]][[Sun Map| Map]]")
    }

    func testAnAliasInsideATableKeepsTheOriginalColumns() throws {
        let text = "| [[Sun]] | A |\n| --- | --- |"
        let saved = try replace(text, "Sun", "Day")
        XCTAssertEqual(saved, "| [[Sun\\|Day]] | A |\n| --- | --- |")
        let table = try XCTUnwrap(MarkdownBlocks(saved).tables.first)
        XCTAssertEqual(table[0, 0], "[[Sun|Day]]")
        XCTAssertEqual(table[0, 1], "A")
    }

    func testAnInvalidWikilinkLabelCannotBreakTheLinkOrPartiallyApply() {
        for text in ["Sun [[Sun Map]]", "[[Old|Sun]] Sun"] {
            let find = NoteTextSearch(text, query: "Sun", rich: true)
            XCTAssertNil(find.replacement(in: text, at: nil, value: "Day]"))
            XCTAssertNil(find.replacement(in: text, at: nil, value: "Day\nMoon"))
        }
    }

    func testInjectedDelimitersCannotChangeALinkDestination() throws {
        let text = "[Sun](doc.md)"
        let updated = try replace(text, "Sun", "Day](other.md)")
        XCTAssertEqual(updated, "[Day\\](other.md)](doc.md)")
        XCTAssertEqual(ReadingInline.parse(updated).compactMap(\.destination), ["doc.md"])
        for original in [text, "[[Sun]]", "[[Old|Sun]]"] {
            let find = NoteTextSearch(original, query: "Sun", rich: true)
            XCTAssertNil(find.replacement(in: original, at: 0, value: "\u{60}Day\u{60}"))
        }
    }

    func testEquationCanContainLinkLikeTextButItsCodeExampleStillMatches() throws {
        let text = "$A = [[x]]$ and $f(x) = [0](x)$ and \u{60}$x$\u{60}"
        XCTAssertEqual(try replace(text, "x", "y"), "$A = [[x]]$ and $f(x) = [0](x)$ and \u{60}$y$\u{60}")
    }

    func testWikilinkSyntaxInCodeAndEmbedsIsNeverAliased() throws {
        let text = "\u{60}[[Sun]]\u{60} ![[Sun.png]] [Sun](Sun.md)\n~~~\n[[Sun]]\n~~~"
        let expected = "\u{60}[[Day]]\u{60} ![[Sun.png]] [Day](Sun.md)\n~~~\n[[Day]]\n~~~"
        XCTAssertEqual(try replace(text, "Sun", "Day"), expected)
    }

    func testRichFindKeepsDisplayEquationsIntactIncludingIndentationAndDelimiters() throws {
        let equation = "  $$\r\nx + x\r\n  $$"
        let text = "x\r\n" + equation + "\r\nx"
        XCTAssertEqual(try replace(text, "x", "y"), "y\r\n" + equation + "\r\ny")
        XCTAssertTrue(NoteTextSearch(text, query: "$$", rich: true).ranges.isEmpty)
        XCTAssertEqual(NoteTextSearch(text, query: "x").ranges.count, 4)
        XCTAssertEqual(NoteTextSearch(text, query: "$$").ranges.count, 2)
        XCTAssertEqual(try replace("~~~\n$$\nx\n$$\n~~~", "x", "z"), "~~~\n$$\nz\n$$\n~~~")
        XCTAssertEqual(try replace("$$\nx", "x", "z"), "$$\nz")
    }

    func testInlineEquationsSeparateSearchRegionsButCodeExamplesStayEditable() throws {
        let text = "x and $x^2$ then x.\n$$x^2$$\n\u{60}$x$\u{60} and $x$."
        let expected = "y and $x^2$ then y.\n$$x^2$$\n\u{60}$y$\u{60} and $x$."
        XCTAssertEqual(try replace(text, "x", "y"), expected)
        XCTAssertTrue(NoteTextSearch(text, query: "and.*then", regex: true, rich: true).ranges.isEmpty)
        XCTAssertEqual(try replace("save $5 and $10 today", "5", "6"), "save $6 and $10 today")
    }
}
