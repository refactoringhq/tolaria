import XCTest
@testable import TolariaCore

final class EmptyReplacementTests: XCTestCase {
    func testMultipleAdjacentRemovalsLeaveNoEmptyFormattingOrDivider() throws {
        for wrapper in ["**xx**", "*xx*", "***xx***", "~~xx~~", "==xx==", "[xx](title.md)", "\u{60}xx\u{60}"] {
            let text = "Keep\n" + wrapper + "\nLast"
            let rich = NoteTextSearch(text, query: "x", rich: true)
            XCTAssertEqual(rich.ranges.count, 2)
            let one = try XCTUnwrap(rich.replacement(in: text, at: 1, value: ""))
            XCTAssertEqual(one.applying(to: text), text.replacingOccurrences(of: "xx", with: "x"))
            let all = try XCTUnwrap(rich.replacement(in: text, at: nil, value: ""))
            XCTAssertEqual(all.applying(to: text), "Keep\n\nLast")
            let raw = NoteTextSearch(text, query: "x")
            let plain = try XCTUnwrap(raw.replacement(in: text, at: nil, value: ""))
            XCTAssertEqual(plain.applying(to: text), text.replacingOccurrences(of: "x", with: ""))
        }
    }

    func testCoalescedRemovalRetainsPartialFormattingAndProtectedObjects() throws {
        let text = "🍎 **Keepxx**xx[xx](x.md)xx![](x.png)***xx***\n- xx*xxLeft*"
        let found = NoteTextSearch(text, query: "x", rich: true)
        let all = try XCTUnwrap(found.replacement(in: text, at: nil, value: ""))
        XCTAssertEqual(all.applying(to: text), "🍎 **Keep**![](x.png)\n- *Left*")
    }

    func testRemovingAWrapperCannotSplitAnEmojiOrChangeItsNeighbor() {
        let text = "1*xx*\u{FE0F}\u{20E3}"
        let all = NoteTextSearch(text, query: "x", rich: true)
        XCTAssertNil(all.replacement(in: text, at: nil, value: ""))
        let single = NoteTextSearch(text, query: "xx", rich: true)
        XCTAssertNil(single.replacement(in: text, at: 0, value: ""))
    }

    func testFastPathRejectsAPartialKeycapButAcceptsItsWholeGrapheme() throws {
        let text = "1*\u{FE0F}\u{20E3}"
        let partial = NoteTextSearch(text, query: "*", rich: true)
        XCTAssertNil(partial.replacement(in: text, at: 0, value: "2"))
        XCTAssertNil(partial.replacement(in: text, at: nil, value: "2"))
        let complete = NoteTextSearch(text, query: "*\u{FE0F}\u{20E3}", rich: true)
        let all = try XCTUnwrap(complete.replacement(in: text, at: nil, value: "2"))
        XCTAssertEqual(all.applying(to: text), "12")
    }

    func testCapturesOnlyJoinNeighborsThatExpandToEmptyText() throws {
        let text = "A ***xx***yxx **xyx** [xx](x.md) B"
        let found = NoteTextSearch(text, query: "x|(y)", regex: true, rich: true)
        let all = try XCTUnwrap(found.replacement(in: text, at: nil, value: "$1"))
        XCTAssertEqual(all.applying(to: text), "A y **y**  B")
    }
}
