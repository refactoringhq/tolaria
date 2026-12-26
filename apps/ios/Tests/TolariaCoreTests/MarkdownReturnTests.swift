import Foundation
import XCTest
@testable import TolariaCore

final class MarkdownReturnTests: XCTestCase {
    private func split(_ sample: String) throws -> MarkdownEdit? {
        let before = try XCTUnwrap(sample.firstIndex(of: "|"))
        let caret = NSRange(location: sample[..<before].utf16.count, length: 0)
        let text = sample.replacingOccurrences(of: "|", with: "")
        let selection = try XCTUnwrap(MarkdownSelection(caret, in: text))
        return selection.listReturn(in: MarkdownSyntax.tokens(in: text))
    }

    private func verify(_ sample: String, _ expected: String, line: UInt = #line) throws {
        let change = try XCTUnwrap(try split(sample), line: line)
        let output = change.applying(to: sample.replacingOccurrences(of: "|", with: ""))
        let marked = MarkdownEdit(change.selection, "|").applying(to: output)
        XCTAssertEqual(marked, expected, line: line)
    }

    func testSplitTaskResetsOnlyTheNewBoxAndKeepsIndentation() throws {
        try verify("# Travel\n  - [x] 📷|lens\nPlan", "# Travel\n  - [x] 📷\n  - [ ] |lens\nPlan")
        try verify("\t* [X] Done|", "\t* [X] Done\n\t* [ ] |")
        try verify("+ [ ] Target|", "+ [ ] Target\n+ [ ] |")
    }

    func testContinuationPreservesMarkerAndNumberStyle() throws {
        try verify("- one|", "- one\n- |")
        try verify("* one|", "* one\n* |")
        try verify("+ one|", "+ one\n+ |")
        try verify("  09) one|", "  09) one\n  10) |")
        try verify("3. one| and two", "3. one\n4. | and two")
        try verify("003. tea|", "003. tea\n004. |")
        try verify("1. 🥣|\r\nLater", "1. 🥣\r\n2. |\r\nLater")
    }

    func testEmptyRowExitsOrLiftsOneLevel() throws {
        try verify("- one\n- |", "- one\n|")
        try verify("2. | \nAfter", "|\nAfter")
        try verify("+ [x] |", "|")
        try verify("- one\n  + |", "- one\n+ |")
        try verify("  - one\n    - [ ] |", "  - one\n  - [ ] |")
        try verify("\t* |", "* |")
    }

    func testReturnAtTheStartKeepsTheCompletedTaskWithItsLabel() throws {
        try verify("- [x] |Pack", "- [ ] \n- [x] |Pack")
        try verify("  * [X] |Song", "  * [ ] \n  * [X] |Song")
        try verify("  * [X] |\nMore", "* [X] |\nMore")
    }

    func testMathDoesNotRestartAListOrAffectSubsequentLists() throws {
        XCTAssertNil(try split("$$\n- a + b|\n$$"))
        XCTAssertNil(try split("$$\n- a|"))
        try verify("$$\n- a + b\n$$\n- plan|", "$$\n- a + b\n$$\n- plan\n- |")
        try verify("~~~\n$$\n~~~\n- plan|", "~~~\n$$\n~~~\n- plan\n- |")
    }

    func testAdditionalSpacesStayWithTheCompletedTask() throws {
        try verify("- [x]  |Pack", "- [ ] \n- [x]  |Pack")
        try verify("    + [x]\t\t|Blog", "    + [ ] \n    + [x]\t\t|Blog")
    }

    func testLiteralMarkupRemainsUntouched() throws {
        XCTAssertNil(try split("<pre>\n- |\n</pre>"))
        XCTAssertNil(try split("<!--\n- [x] No|"))
        try verify("<pre>\n- \n</pre>\n- Plan|", "<pre>\n- \n</pre>\n- Plan\n- |")
    }

    func testHTMLLiteralBoundariesDoNotConfuseAnEmailWithATag() throws {
        XCTAssertNil(try split("<TEXTAREA rows=\"3\">\n- |\n</textarea>"))
        XCTAssertNil(try split("<pre class=\"sample\">\n- |"))
        try verify("<prelude@example.com>\n- plan|", "<prelude@example.com>\n- plan\n- |")
    }

    func testSpacedThematicBreaksAreNotListItems() throws {
        for sample in ["- - -|", "* * * *|", "   - --  |", "** *|"] {
            XCTAssertNil(try split(sample), sample)
        }
        try verify("+ + +|", "+ + +\n+ |")
        try verify("- - |", "- - \n- |")
    }

    func testOnlyAppliesToACaretWithinAListBody() throws {
        for sample in ["|", "title|", "# Title|", "~~~\n- [x] raw|\n~~~", "-| text", "---|"] {
            XCTAssertNil(try split(sample), sample)
        }
        let text = "- note"
        let selection = try XCTUnwrap(MarkdownSelection(NSRange(location: 2, length: 3), in: text))
        XCTAssertNil(selection.listReturn(in: MarkdownSyntax.tokens(in: text)))
    }
}
