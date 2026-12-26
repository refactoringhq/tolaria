import XCTest
@testable import TolariaCore

final class NativeHistoryTests: XCTestCase {
    func testTrailRestoresMovedNotesInBothDirectionsAndSkipsRemovedPaths() {
        var history = NavigationHistory()
        history.visit(Location(scope: .inbox, path: nil))
        history.visit(Location(scope: .folder("Old"), path: "Old/A.md", archived: true))
        history.visit(Location(scope: .neighborhood("Old/A.md"), path: "B.md"))
        history.visit(Location(scope: .all, path: "C.md"))
        _ = history.back()
        history.reconcile(moved: ["Old": "New", "Old/A.md": "New/A.md", "C.md": "See.md"], deleted: [])
        XCTAssertEqual(history.current, Location(scope: .neighborhood("New/A.md"), path: "B.md"))
        XCTAssertEqual(history.previousNote, "New/A.md")
        XCTAssertEqual(history.nextNote, "See.md")
        XCTAssertEqual(history.back(), Location(scope: .folder("New"), path: "New/A.md", archived: true))
        XCTAssertNil(history.previousNote)
        history.reconcile(moved: [:], deleted: ["B.md"])
        XCTAssertEqual(history.forward(), Location(scope: .all, path: "See.md"))
        XCTAssertFalse(history.canGoForward)
    }

    func testNoteTrailStopsAtAListAndCannotReopenItsOwnSelection() {
        var history = NavigationHistory()
        history.visit(Location(scope: .all, path: "A.md"))
        history.visit(Location(scope: .inbox, path: nil))
        history.visit(Location(scope: .inbox, path: "A.md"))
        history.visit(Location(scope: .inbox, path: "A.md"))
        XCTAssertNil(history.previousNote)
        XCTAssertNil(history.nextNote)
        history.visit(Location(scope: .inbox, path: "B.md"))
        XCTAssertEqual(history.previousNote, "A.md")
    }

    func testEdgeSwipeAdmitsOnlyDeliberateHorizontalMotionFromTheTrailingEdge() {
        XCTAssertTrue(InspectorSwipe(start: 385, width: 400).opens(horizontal: -75, vertical: 9))
        XCTAssertFalse(InspectorSwipe(start: 375, width: 400).opens(horizontal: -75, vertical: 9))
        XCTAssertFalse(InspectorSwipe(start: 390, width: 400).opens(horizontal: -12, vertical: 2))
        XCTAssertFalse(InspectorSwipe(start: 390, width: 400).opens(horizontal: -80, vertical: 70))
        XCTAssertFalse(InspectorSwipe(start: 390, width: 400).opens(horizontal: 75, vertical: 2))
        XCTAssertTrue(InspectorSwipe(start: 8, width: 400, rtl: true).opens(horizontal: 70, vertical: 2))
    }
}
