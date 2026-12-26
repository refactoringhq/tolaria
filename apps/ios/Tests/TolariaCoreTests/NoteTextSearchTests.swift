import XCTest
@testable import TolariaCore

final class NoteTextSearchTests: XCTestCase {
    func testLiteralSearchPreservesUTF16PositionsAndWraps() {
        let text = "🍇 A+B a+b"
        let found = NoteTextSearch(text, query: "a+b")
        XCTAssertEqual(found.ranges, [NSRange(location: 3, length: 3), NSRange(location: 7, length: 3)])
        XCTAssertEqual(found.moving(from: 0, by: -1), 1)
        XCTAssertEqual(found.moving(from: 1, by: 1), 0)
        XCTAssertEqual(NoteTextSearch(text, query: "A+B", matchCase: true).ranges.count, 1)
    }

    func testReplaceAllWithCapturesDoesNotShiftOffsets() throws {
        let text = "x1 x22 end"
        let found = NoteTextSearch(text, query: #"x(\d+)"#, regex: true)
        let all = try XCTUnwrap(found.replacement(in: text, at: nil, value: "No. $1"))
        XCTAssertEqual(all.applying(to: text), "No. 1 No. 22 end")
        let current = try XCTUnwrap(found.replacement(in: text, at: 1, value: "y$1"))
        XCTAssertEqual(current.applying(to: text), "x1 y22 end")
    }

    func testRejectsBrokenNestedAndZeroWidthRegexes() {
        for query in ["(", "(a+)+$", "^"] {
            let result = NoteTextSearch("abc", query: query, regex: true)
            XCTAssertNotNil(result.problem)
            XCTAssertTrue(result.ranges.isEmpty)
            XCTAssertNil(result.replacement(in: "abc", at: nil, value: "bad"))
        }
    }

    func testStaleMatchCannotOverwriteUpdatedText() {
        let result = NoteTextSearch("alpha", query: "alpha")
        XCTAssertNil(result.replacement(in: "omega", at: 0, value: "oops"))
    }

    func testRichSearchExcludesLinkDestinationsAndKeepsFormatting() throws {
        let text = "[Label](https://site.test) **word**"
        XCTAssertTrue(NoteTextSearch(text, query: "site", rich: true).ranges.isEmpty)
        let result = NoteTextSearch(text, query: "word", rich: true)
        let edit = try XCTUnwrap(result.replacement(in: text, at: 0, value: "new"))
        XCTAssertEqual(edit.applying(to: text), "[Label](https://site.test) **new**")
    }

    func testReplacingAcrossPartialAndCompleteEmphasisKeepsBalancedMarkers() throws {
        let text = "**One** plus *two* now"
        let found = NoteTextSearch(text, query: "One plus two", rich: true)
        let edit = try XCTUnwrap(found.replacement(in: text, at: 0, value: "Three"))
        XCTAssertEqual(edit.applying(to: text), "**Three** now")
        let second = NoteTextSearch(text, query: "plus two", rich: true)
        let other = try XCTUnwrap(second.replacement(in: text, at: nil, value: "again"))
        XCTAssertEqual(other.applying(to: text), "**One** again now")
    }

    func testRichFindDoesNotEditTheTaskMarker() throws {
        let text = "- [x] Example"
        let found = NoteTextSearch(text, query: "x", rich: true)
        let edit = try XCTUnwrap(found.replacement(in: text, at: nil, value: "X"))
        XCTAssertEqual(edit.applying(to: text), "- [x] EXample")
    }

    func testRichReplaceAllPreservesListAndQuotePrefixes() throws {
        let text = "- first-name\n  - second-name\n12. one-two\n> no-one\n- [x] last-name"
        let found = NoteTextSearch(text, query: "-", rich: true)
        XCTAssertEqual(found.ranges.count, 5)
        let edit = try XCTUnwrap(found.replacement(in: text, at: nil, value: " "))
        XCTAssertEqual(edit.applying(to: text), "- first name\n  - second name\n12. one two\n> no one\n- [x] last name")
        XCTAssertTrue(NoteTextSearch(text, query: "12.", rich: true).ranges.isEmpty)
        XCTAssertTrue(NoteTextSearch(text, query: ">", rich: true).ranges.isEmpty)
        XCTAssertEqual(NoteTextSearch(text, query: "-").ranges.count, 8)
    }

    func testRichReplacementCannotSwallowABlockBoundary() {
        for prefix in ["", "- [x] ", "## ", "1. ", "> "] {
            let text = "One\r\n\r\n" + prefix + "Two"
            let rich = NoteTextSearch(text, query: #"One\s+Two"#, regex: true, rich: true)
            XCTAssertTrue(rich.ranges.isEmpty)
            XCTAssertNil(rich.replacement(in: text, at: nil, value: "Done"))
            let raw = NoteTextSearch(text, query: #"One[\s\S]+Two"#, regex: true)
            XCTAssertEqual(raw.replacement(in: text, at: 0, value: "Done")?.applying(to: text), "Done")
        }
    }

    func testAnchoredRegexFindsRenderedBlocksAndKeepsCaptures() throws {
        let text = "🍇\r\n\r\n## **Two**\r\n- [x] Two\r\n  12. Two\r\n> Two"
        let rich = NoteTextSearch(text, query: #"^(Tw)o$"#, regex: true, rich: true)
        XCTAssertEqual(rich.ranges.count, 4)
        let replacement = try XCTUnwrap(rich.replacement(in: text, at: nil, value: "$1ice"))
        XCTAssertEqual(replacement.applying(to: text), text.replacingOccurrences(of: "Two", with: "Twice"))
    }

    func testBulletIsNotTheFirstDelimiterOfAnItalicRun() throws {
        let text = "* *Two*\n\n---\n\n* [ ] Two"
        let found = NoteTextSearch(text, query: "^Two$", regex: true, rich: true)
        let change = try XCTUnwrap(found.replacement(in: text, at: nil, value: "Five"))
        XCTAssertEqual(change.applying(to: text), "* *Five*\n\n---\n\n* [ ] Five")
        XCTAssertTrue(NoteTextSearch(text, query: "-", rich: true).ranges.isEmpty)
    }

    func testNonbreakingSeparatorsStayWithTheirMarker() {
        let text = "-\u{00a0}Two\n- [x]\u{2002}Two\n>\tTwo"
        let spaces = NoteTextSearch(text, query: #"^\s+"#, regex: true, rich: true)
        XCTAssertNil(spaces.replacement(in: text, at: nil, value: ""))
        let anchored = NoteTextSearch(text, query: "^Two$", regex: true, rich: true)
        XCTAssertEqual(anchored.ranges.count, 3)
    }

    func testQuotedListsAndSpacedDividersRemainStructural() throws {
        let text = "> - [x] Keep\n> > 2. Keep\n- - -\n> ## Keep\n* * *\n> ---\n> > - - -\n> * * *"
        let found = NoteTextSearch(text, query: "x", rich: true)
        XCTAssertNil(found.replacement(in: text, at: nil, value: "y"))
        for marker in ["-", "*", "2.", ">", "#"] {
            XCTAssertTrue(NoteTextSearch(text, query: marker, rich: true).ranges.isEmpty)
        }
        let start = NoteTextSearch(text, query: "^Keep", regex: true, rich: true)
        let change = try XCTUnwrap(start.replacement(in: text, at: nil, value: "Save"))
        XCTAssertEqual(change.applying(to: text), text.replacingOccurrences(of: "Keep", with: "Save"))
    }

    func testManyRichListReplacementsMaintainEveryRowAndItsSeparator() {
        let text = String(repeating: "- Item\r\n", count: 1_000)
        let result = NoteTextSearch(text, query: "Item", rich: true)
        let updated = result.replacement(in: text, at: nil, value: "Task")
        XCTAssertEqual(updated?.applying(to: text), String(repeating: "- Task\r\n", count: 1_000))
    }

    func testOutlineSkipsFencesAndGuardsAgainstStaleSectionOffsets() throws {
        let text = "# Title\n```\n## Example\n```\n## One\n### One\n"
        let outline = NoteOutline(text)
        XCTAssertEqual(outline.items.map(\.title), ["Title", "One", "One"])
        XCTAssertEqual(outline.items.map(\.level), [1, 2, 3])
        let target = try XCTUnwrap(outline.items.last)
        XCTAssertNil(outline.location(of: target, in: "!\n" + text))
        XCTAssertEqual(outline.location(of: target, in: text), (text as NSString).range(of: "### One").location)
    }
}
