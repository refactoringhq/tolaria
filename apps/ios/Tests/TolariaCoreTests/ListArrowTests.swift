import XCTest
@testable import TolariaCore

final class ListArrowTests: XCTestCase {
    let rows = ["third", "first", "other", "last"]

    func testMatchesVisibleMobileOrderingWithoutWrapping() {
        var cursor = ListArrowCursor()
        XCTAssertNil(cursor.move(.next, in: [], current: "first"))
        XCTAssertEqual(cursor.move(.next, in: rows, current: "first")?.path, "other")
        XCTAssertEqual(cursor.move(.previous, in: rows, current: "first")?.path, "third")
        XCTAssertEqual(cursor.move(.previous, in: rows, current: "third")?.path, "third")
        XCTAssertEqual(cursor.move(.next, in: rows, current: "last")?.path, "last")
        XCTAssertEqual(cursor.move(.next, in: rows, current: nil)?.path, "first")
        XCTAssertEqual(cursor.move(.previous, in: rows, current: "filtered")?.path, "third")
    }

    func testShiftExtendsShrinksAndCrossesTheOriginalAnchor() {
        var cursor = ListArrowCursor()
        var selected: Set<String>?
        func extend(_ direction: ListArrowCursor.Direction) -> Set<String>? {
            let step = cursor.move(direction, in: rows, current: "first", selected: selected, extending: true)
            selected = step?.selection
            return selected
        }
        XCTAssertEqual(extend(.next), ["first", "other"])
        XCTAssertEqual(extend(.next), ["first", "other", "last"])
        XCTAssertEqual(extend(.previous), ["first", "other"])
        XCTAssertEqual(extend(.previous), ["first"])
        XCTAssertEqual(extend(.previous), ["first", "third"])
    }

    func testManualSelectionStaysIntactAndHiddenRowsAreNotAdded() {
        var cursor = ListArrowCursor()
        let manual: Set<String> = ["third", "other"]
        let step = cursor.move(.next, in: rows, current: nil, selected: manual, extending: true)
        XCTAssertEqual(step?.selection, ["third", "other", "last"])
        let filtered = cursor.move(.previous, in: ["first", "last"], current: "third",
                                   selected: step?.selection, extending: true)
        XCTAssertEqual(filtered?.selection, ["first", "last"])
        let next = cursor.move(.next, in: rows, current: "first", selected: ["first"])
        XCTAssertEqual(next?.selection, ["other"])
        XCTAssertNil(cursor.move(.next, in: rows, current: "other")?.selection)
    }

    func testKeyboardCanRevealRowsBeyondTheInitialWindow() throws {
        var cursor = ListArrowCursor()
        var window = LibraryWindow()
        let rows = (0..<1_000).map(String.init)
        let step = try XCTUnwrap(cursor.move(.next, in: rows, current: "780"))
        step.reveal(in: &window)
        XCTAssertGreaterThan(window.limit, 781)
        XCTAssertEqual(step.path, "781")
    }

    func testTextSelectionAndCompositionKeepNavigationAndPullGesturesNative() {
        let caret = NSRange(location: 12, length: 0)
        XCTAssertTrue(EditorInput.idle(focused: false, marked: false, selection: caret))
        XCTAssertFalse(EditorInput.idle(focused: true, marked: false, selection: caret))
        XCTAssertFalse(EditorInput.idle(focused: false, marked: true, selection: caret))
        let selection = NSRange(location: 1, length: 7)
        XCTAssertFalse(EditorInput.idle(focused: false, marked: false, selection: selection))
    }
}
