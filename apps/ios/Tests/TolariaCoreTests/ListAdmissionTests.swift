import XCTest
@testable import TolariaCore

final class ListAdmissionTests: XCTestCase {
    private let first = Note(path: "One.md", source: "# One", modified: .distantPast)
    private let second = Note(path: "Two.md", source: "# Two", modified: .distantPast)

    func testChangingSelectionDoesNotAdoptAReplacementAtAnAlreadyMarkedPath() {
        let saved = Library(notes: [first, second])
        let updated = saved.replacing(first.revised(source: "# Changed during sync", modified: first.modified))
        var marked = MarkedNotes(selecting: first)
        marked.update([first.path, second.path], in: updated)
        let request = marked.admission(for: [second.path, first.path], vault: "desk")
        XCTAssertEqual(request?.notes.first?.path, second.path)
        XCTAssertNil(request?.deletion(in: "desk", library: updated))
        marked.update([second.path], in: updated)
        marked.update([second.path, first.path], in: updated)
        let fresh = marked.admission(for: [first.path, second.path], vault: "desk")
        XCTAssertNotNil(fresh?.deletion(in: "desk", library: updated))
        XCTAssertNil(marked.admission(for: [first.path, "missing.md"], vault: "desk"))
    }

    func testDeleteConfirmationRejectsReplacedOrMissingNotesAsAUnit() {
        let saved = Library(notes: [first, second])
        let updated = saved.replacing(second.revised(source: "# New file", modified: second.modified))
        let single = ListAdmission(vault: "desk", notes: [second])
        let group = ListAdmission(vault: "desk", notes: [first, second])
        XCTAssertNil(single.deletion(in: "desk", library: updated))
        XCTAssertNil(group.deletion(in: "desk", library: updated))
        XCTAssertNil(group.deletion(in: "desk", library: saved.removing(first)))
        XCTAssertNil(single.deletion(in: "other", library: saved))
        XCTAssertNil(group.deletion(in: nil, library: saved))
    }

    func testConfirmedDeletionPreservesTheOriginalTargetsWhenUnrelatedRowsChange() {
        let saved = Library(notes: [first, second])
        let updated = saved.replacing(second.revised(source: "# Revised", modified: second.modified))
        let single = ListAdmission(vault: "desk", notes: [first])
        guard case .delete(let path, _, _) = single.deletion(in: "desk", library: updated) else {
            return XCTFail("Unrelated edits must not cancel the user's choice")
        }
        XCTAssertEqual(path, first.path)
        let group = ListAdmission(vault: "desk", notes: [second, first])
        guard case .bulk(let paths, .delete) = group.deletion(in: "desk", library: saved) else {
            return XCTFail("The confirmed group must stay together")
        }
        XCTAssertEqual(paths, [second.path, first.path])
    }

    func testIndependentRowsRemainEligibleDuringOtherEdits() throws {
        let firstChange = ListAdmission(vault: "desk", notes: [first])
        let secondChange = ListAdmission(vault: "desk", notes: [second])
        let documents = Library(notes: [first, second])
        let updated = documents.replacing(first.revised(source: "# One again", modified: Date()))
        XCTAssertFalse(firstChange.current(in: "desk", library: updated))
        XCTAssertTrue(secondChange.current(in: "desk", library: updated))
        XCTAssertFalse(secondChange.current(in: "elsewhere", library: documents))
        XCTAssertFalse(secondChange.current(in: "desk", library: documents.removing(second)))
    }

    func testQueuedBulkActionChecksEveryOriginalByteWithoutUnicodeFolding() {
        let original = second.revised(source: "café", modified: .distantPast)
        let replacement = second.revised(source: "cafe\u{301}", modified: .distantPast)
        let request = ListAdmission(vault: "desk", notes: [first, original])
        let updated = Library(notes: [first, replacement])
        XCTAssertFalse(request.current(in: "desk", library: updated))
    }
}
