import XCTest
@testable import TolariaCore

final class QuickOpenFilterTests: XCTestCase {
    private let target = Note(path: "Work/Plan.md", source: """
    ---
    type: Meeting
    _favorite: 1
    ---
    # Review the plan
    """, modified: .distantPast)
    private let other = Note(path: "Plan.md", source: "# Plan", modified: .distantPast)

    func testScopeIsAppliedBeforeRankingAndTheSixteenResultLimit() {
        let otherHits = (1...24).map { Note(path: "Plan\($0).md", source: "# Plan", modified: .distantPast) }
        let library = Library(notes: otherHits + [target], assets: ["plan.pdf"])
        let recents = SearchRecents()
        XCTAssertEqual(library.destinations("plan", recent: recents).count, 16)
        let scoped = library.destinations("plan", recent: recents, within: [target.path])
        XCTAssertEqual(scoped.map(\.path), [target.path])
        XCTAssertTrue(library.destinations("plan", recent: recents, within: []).isEmpty)
    }

    func testRefiningAnEmptyQueryDoesNotHideNotesBehindUnrelatedRecents() {
        var recents = SearchRecents()
        recents.remember(query: "plan", path: other.path)
        let library = Library(notes: [target, other], assets: [])
        let refined = library.destinations("", recent: recents, within: [target.path])
        XCTAssertEqual(refined.map(\.path), [target.path])
        XCTAssertEqual(library.destinations("", recent: recents).map(\.path), [other.path])
    }

    func testFiltersIntersectAndRemainRemovableAfterChangingScope() {
        let archived = Note(path: "Past.md", source: "---\n_archived: true\ntype: Letter\n---", modified: .now)
        let selected: [QuickOpenFilter] = [.type("Meeting"), .folder("Work"), .favorite]
        let all = QuickOpenOptions(notes: [target, other, archived], filters: [])
        XCTAssertTrue(selected.allSatisfy(all.choices.contains))
        XCTAssertFalse(all.choices.contains(.type("Letter")))
        let scoped = QuickOpenOptions(notes: [target, other], filters: selected)
        XCTAssertEqual(scoped.paths, [target.path])
        let empty = QuickOpenOptions(notes: [other], filters: selected)
        XCTAssertEqual(empty.choices, selected)
        XCTAssertTrue(empty.paths.isEmpty)
    }
}
