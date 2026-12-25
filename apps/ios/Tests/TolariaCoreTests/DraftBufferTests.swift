import XCTest
@testable import TolariaCore

final class DraftBufferTests: XCTestCase {
    func testReadAndFocusDoNotWriteAndLateCompletionsKeepLatestKeystrokes() throws {
        var draft = DraftBuffer(path: "a.md", original: "# One")
        XCTAssertNil(draft.prepare())
        draft.text = "# Two"
        let first = try XCTUnwrap(draft.prepare())
        draft.text = "# Three"
        XCTAssertNil(draft.prepare())
        draft.finish(first, success: true)
        let second = try XCTUnwrap(draft.prepare())
        XCTAssertEqual(second.expected, "# Two")
        XCTAssertEqual(second.content, "# Three")
        draft.finish(first, success: true)
        XCTAssertNil(draft.prepare())
        draft.finish(second, success: false)
        XCTAssertEqual(draft.prepare()?.content, "# Three")
    }

    func testUndoDuringSaveWritesReversalAndComparesExactBytes() throws {
        var draft = DraftBuffer(path: "a.md", original: "\u{00e9}")
        draft.text = "e\u{301}"
        let first = try XCTUnwrap(draft.prepare())
        draft.text = "\u{00e9}"
        draft.finish(first, success: true)
        XCTAssertTrue(draft.dirty)
        XCTAssertEqual(draft.prepare()?.expected.utf8.count, 3)
    }
}
