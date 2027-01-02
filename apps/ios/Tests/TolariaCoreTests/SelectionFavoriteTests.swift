import XCTest
@testable import TolariaCore

final class SelectionFavoriteTests: XCTestCase {
    private let existing = "---\n_favorite: true\n_favorite_index: 7\n_archived: true\n---\n# Plan\n"
    private let text = "---\nstatus: Pending # keep\n---\n# Plan\n"

    private func note(_ path: String, _ source: String? = nil) -> Note {
        Note(path: path, source: source ?? text, modified: .distantPast)
    }

    func testMixedSelectionPreservesFavoritesAndAppendsInVisibleOrder() throws {
        let first = note("A.md")
        let second = note("B.md")
        let saved = note("Saved.md", existing)
        let edits = try FavoriteMutation.selecting([second, saved, first], desired: true, from: [first, second, saved])
        XCTAssertEqual(edits.map(\.path), ["B.md", "A.md"])
        let starred = try edits.map { note($0.path, try XCTUnwrap(String(data: $0.after, encoding: .utf8))) }
        XCTAssertEqual(starred.map(\.favoriteOrder), [8, 9])
        XCTAssertTrue(starred.allSatisfy(\.favorite))
        let cleared = try FavoriteMutation.selecting(starred, desired: false, from: starred + [saved])
        XCTAssertEqual(cleared.map(\.after), [Data(text.utf8), Data(text.utf8)])
    }

    func testRejectsStaleMembersDuplicatePathsAndInvalidHeaders() {
        let first = note("A.md")
        let stale = note("B.md")
        let bad = note("C.md", "---\ninvalid: [1,\n---\nText")
        XCTAssertThrowsError(try FavoriteMutation.selecting([first, stale], desired: true,
                                                            from: [first, note(stale.path, "new")]))
        XCTAssertThrowsError(try FavoriteMutation.selecting([first, first], desired: true, from: [first]))
        XCTAssertThrowsError(try FavoriteMutation.selecting([first, bad], desired: true, from: [first, bad]))
        let alias = note("a.md")
        XCTAssertThrowsError(try FavoriteMutation.selecting([first, alias], desired: true, from: [first, alias]))
    }

    func testOnlyVerifiedDraftCanAdvanceTheSelectedVersionBeforeSaving() throws {
        let old = note("A.md")
        let other = note("B.md")
        let edited = note(old.path, "# Unsaved draft")
        let request = ListAdmission(vault: "desk", notes: [old, other])
        let library = Library(notes: [edited, other])
        XCTAssertFalse(request.current(in: "desk", library: library))
        XCTAssertNil(request.replacingDraft(at: old.path) { _ in nil })
        XCTAssertNil(request.replacingDraft(at: old.path) { _ in other })
        let captured = try XCTUnwrap(request.replacingDraft(at: old.path) { $0 == old ? edited : nil })
        XCTAssertTrue(captured.current(in: "desk", library: library))
        let newer = Library(notes: [edited, note(other.path, "# New revision")])
        XCTAssertFalse(captured.current(in: "desk", library: newer))
    }

    func testSelectAllRespectsFilterAndNeverRefreshesEarlierIntent() throws {
        let first = note("A.md")
        let second = note("B.md")
        let newer = note("A.md", "Changed elsewhere")
        let library = Library(notes: [newer, second, note("Hidden.md")])
        var marked = MarkedNotes(selecting: first)
        marked.toggleAll(in: [newer, second], library: library)
        XCTAssertEqual(marked.paths, ["A.md", "B.md"])
        let request = try XCTUnwrap(marked.admission(for: ["B.md", "A.md"], vault: "lab"))
        XCTAssertFalse(request.current(in: "lab", library: library))
        marked.toggleAll(in: [newer, second], library: library)
        XCTAssertTrue(marked.paths.isEmpty)
    }
}
