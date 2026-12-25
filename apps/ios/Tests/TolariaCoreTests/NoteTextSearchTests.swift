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
