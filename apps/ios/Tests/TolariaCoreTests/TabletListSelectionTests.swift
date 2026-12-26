import XCTest
@testable import TolariaCore

final class TabletListSelectionTests: XCTestCase {
    private let newer = Note(path: "Bay.md", source: "# Bay\nNorth", modified: Date(timeIntervalSince1970: 20))
    private let older = Note(path: "Air.md", source: "# Air\nSouth", modified: Date(timeIntervalSince1970: 10))

    func testCreatingBesideArchiveRevealsInboxAndPreservesAMatchingView() {
        let selection = TabletListSelection(query: "", sortByTitle: false)
        XCTAssertEqual(selection.collection(for: newer, in: .archive, rows: []), .inbox)
        XCTAssertNil(selection.collection(for: newer, in: .view("Trips"), rows: [newer]))
        let type = Note(path: "Place.md", source: "---\ntype: Type\n---\n# Place", modified: newer.modified)
        XCTAssertEqual(selection.collection(for: type, in: .archive, rows: []), .all)
    }

    func testFollowingTheInboxHonorsOrderFilterAndAnEmptyList() {
        let rows = [newer, older]
        let normal = TabletListSelection(query: "", sortByTitle: false)
        let alphabetical = TabletListSelection(query: "", sortByTitle: true)
        let filtered = TabletListSelection(query: "South", sortByTitle: false)
        XCTAssertEqual(first(normal, rows), newer.path)
        XCTAssertEqual(first(alphabetical, rows), older.path)
        XCTAssertEqual(first(filtered, rows), older.path)
        XCTAssertNil(first(filtered, [newer]))
        XCTAssertNil(first(normal, []))
    }

    func testAutomaticSelectionKeepsBothTravelDirections() {
        var history = NavigationHistory()
        let origin = Location(scope: .archive, path: nil)
        let chosen = Location(scope: .inbox, path: newer.path)
        let other = Location(scope: .all, path: "Cove.md")
        let remaining = Location(scope: .inbox, path: older.path)
        history.visit(origin)
        history.visit(chosen)
        history.visit(other)
        XCTAssertEqual(history.back(), chosen)
        history.replaceCurrent(with: remaining)
        XCTAssertEqual(history.forward(), other)
        XCTAssertEqual(history.back(), remaining)
        XCTAssertEqual(history.back(), origin)
    }

    func testAutomaticSelectionSkipsTheSameDestinationWhenGoingBack() {
        var history = NavigationHistory()
        let origin = Location(scope: .inbox, path: nil)
        let remaining = Location(scope: .inbox, path: older.path)
        history.visit(origin)
        history.visit(remaining)
        history.visit(Location(scope: .inbox, path: newer.path))
        history.replaceCurrent(with: remaining)
        XCTAssertEqual(history.back(), origin)
        XCTAssertEqual(history.forward(), remaining)
    }

    private func first(_ selection: TabletListSelection, _ rows: [Note]) -> String? {
        selection.first(in: rows, library: Library(notes: rows), preferences: VaultListPreferences()) { _ in [] }?.path
    }
}
