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

    func testListActionCanUseOnlyTheDisplayedOrSavedRevisionOfThisDraft() throws {
        let row = Note(path: "a.md", source: "# Caf\u{00e9}", modified: .distantPast)
        let preview = row.revised(source: "# Cafe\u{301}", modified: .now)
        var draft = DraftBuffer(path: preview.path, original: preview.source)
        XCTAssertFalse(draft.represents(row, displaying: preview))
        XCTAssertTrue(draft.represents(preview, displaying: preview))
        draft.text = "# Local"
        let local = preview.revised(source: draft.text, modified: .now)
        XCTAssertTrue(draft.represents(preview, displaying: local))
        XCTAssertTrue(draft.represents(local, displaying: local))
        let write = try XCTUnwrap(draft.prepare())
        draft.finish(write, success: true)
        XCTAssertFalse(draft.represents(preview, displaying: local))
        let other = Note(path: "b.md", source: local.source, modified: .now)
        XCTAssertFalse(draft.represents(other, displaying: local))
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
