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

    func testPositionBelongsToOneVisitEvenWhenLinksFormACycle() throws {
        var history = NavigationHistory()
        let first = Location(scope: .inbox, path: "A.md")
        let second = Location(scope: .inbox, path: "B.md")
        history.visit(first)
        history.remember(NotePosition(text: "First", offset: 340), for: "A.md")
        history.visit(second, linked: true)
        history.remember(NotePosition(text: "Second", offset: 960), for: "B.md")
        history.visit(first, linked: true)
        XCTAssertNil(history.position)
        XCTAssertTrue(history.hasLinkedRoute)
        XCTAssertEqual(history.linkedSources.map(\.location), [first, second])
        history.remember(NotePosition(text: "First", offset: 720), for: "A.md")
        history.remember(NotePosition(text: "Unrelated"), for: "B.md")
        XCTAssertEqual(history.back(), second)
        XCTAssertEqual(history.position?.offset, 960)
        XCTAssertEqual(history.linkedSources.count, 1)
        XCTAssertEqual(history.back(), first)
        XCTAssertEqual(history.position?.offset, 340)
        XCTAssertTrue(history.hasLinkedRoute)
        XCTAssertTrue(history.linkedSources.isEmpty)
        _ = history.forward()
        XCTAssertEqual(history.forward(), first)
        XCTAssertEqual(history.position?.offset, 720)
        XCTAssertEqual(history.back(steps: 2), first)
        XCTAssertEqual(history.position?.offset, 340)
        history.visit(second)
        XCTAssertFalse(history.hasLinkedRoute)
        XCTAssertTrue(history.linkedSources.isEmpty)
        XCTAssertFalse(history.canGoForward)
    }

    func testReturnPositionsSurviveMovesButSkipDeletedNotesAndStopAtLists() {
        var history = NavigationHistory()
        history.visit(Location(scope: .inbox, path: "Older.md"))
        history.visit(Location(scope: .inbox, path: nil))
        history.visit(Location(scope: .inbox, path: "A.md"))
        history.remember(NotePosition(text: "One", offset: 120), for: "A.md")
        history.visit(Location(scope: .inbox, path: "B.md"), linked: true)
        history.visit(Location(scope: .inbox, path: "C.md"), linked: true)
        history.reconcile(moved: ["A.md": "New.md"], deleted: ["B.md"])
        XCTAssertEqual(history.linkedSources.map(\.location.path), ["New.md"])
        XCTAssertNil(history.back(steps: 4))
        XCTAssertEqual(history.current?.path, "C.md")
        XCTAssertEqual(history.back()?.path, "New.md")
        XCTAssertEqual(history.position?.offset, 120)
        XCTAssertTrue(history.linkedSources.isEmpty)
        history.replaceCurrent(with: Location(scope: .all, path: "Other.md"))
        XCTAssertNil(history.position)
    }

    func testDeletingTheFirstLinkedSourceDoesNotConnectUnrelatedVisits() {
        var history = NavigationHistory()
        history.visit(Location(scope: .inbox, path: "Unrelated.md"))
        history.visit(Location(scope: .inbox, path: "A.md"))
        history.visit(Location(scope: .inbox, path: "B.md"), linked: true)
        history.reconcile(moved: [:], deleted: ["A.md"])
        XCTAssertTrue(history.linkedSources.isEmpty)
        XCTAssertEqual(history.previousNote, "Unrelated.md")
    }

    func testBackSkipsSourcesMissingFromTheLatestFolderListing() {
        var history = NavigationHistory()
        for path in ["A.md", "B.md", "C.md"] {
            history.visit(Location(scope: .inbox, path: path), linked: path != "A.md")
        }
        let notes = ["A.md", "C.md"].map { Note(path: $0, source: $0, modified: .distantPast) }
        var available = history.available(in: Library(notes: notes))
        XCTAssertEqual(available.linkedSources.map(\.location.path), ["A.md"])
        XCTAssertEqual(available.back()?.path, "A.md")
        XCTAssertEqual(available.forward()?.path, "C.md")
        XCTAssertEqual(history.previousNote, "B.md")
    }

    func testQueuedBackTracksTheVisitWhenAnIntermediateNoteDisappears() throws {
        var history = NavigationHistory()
        history.visit(Location(scope: .inbox, path: nil))
        for path in ["A.md", "B.md", "C.md"] {
            history.visit(Location(scope: .inbox, path: path), linked: path != "A.md")
        }
        let ticket = try XCTUnwrap(history.destination(backward: true, steps: 2))
        history.reconcile(moved: ["A.md": "Folder/A.md"], deleted: ["B.md"])
        XCTAssertEqual(history.distance(to: ticket, backward: true), 1)
        history.reconcile(moved: [:], deleted: ["Folder/A.md"])
        XCTAssertNil(history.distance(to: ticket, backward: true))
    }

    func testPositionRejectsAnotherBodyWithTheSameLength() {
        let marker = NotePosition(text: "One", offset: 448)
        XCTAssertTrue(marker.matches("One"))
        XCTAssertFalse(marker.matches("Two"))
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
