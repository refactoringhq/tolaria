import XCTest
@testable import TolariaCore

final class VaultFeedbackTests: XCTestCase {
    let saved = VaultChange(moved: [:], deleted: [], changedPaths: ["Entry.md"], canUndo: true, canRedo: false)

    func testFeedbackOnlyFollowsReversibleWrites() {
        let empty = VaultChange(moved: [:], deleted: [], changedPaths: [], canUndo: true, canRedo: false)
        XCTAssertNil(VaultFeedback(.delete(path: "a"), result: empty))
        let locked = VaultChange(moved: [:], deleted: [], changedPaths: ["a"], canUndo: false, canRedo: false)
        XCTAssertNil(VaultFeedback(.delete(path: "a"), result: locked))
        XCTAssertEqual(VaultFeedback(.delete(path: "a"), result: saved)?.key, "mobile.workspace.action.deleted")
        XCTAssertNil(VaultFeedback(.createFolder(path: "a"), result: saved))
    }

    func testMessageDescribesActualChangeInsteadOfOldSelection() {
        let header = "---\n_archived: true\n_organized: true\n---\n"
        XCTAssertEqual(revision("", header), "mobile.workspace.action.archived")
        XCTAssertEqual(revision(header, ""), "mobile.workspace.action.unarchived")
        let filed = "---\n_organized: true\n---\n"
        XCTAssertEqual(revision("", filed), "mobile.workspace.action.organized")
        XCTAssertEqual(revision(filed, ""), "mobile.workspace.action.unorganized")
        XCTAssertNil(revision("# Title", "# Title 2"))
    }

    func testRepeatedActionsHaveUniqueIdentityAndBulkUsesTheActionName() {
        let action = VaultOperation.bulk(paths: ["First", "Second"], action: .restore)
        let first = VaultFeedback(action, result: saved)
        XCTAssertEqual(first?.key, "mobile.workspace.action.unarchived")
        XCTAssertNotEqual(first?.id, VaultFeedback(action, result: saved)?.id)
        XCTAssertEqual(VaultFeedback(.move(from: "a", to: "b"), result: saved)?.key, "mobile.workspace.action.multiple")
    }

    func testRenameRequiresAConfirmedNoteInTheSameFolder() {
        func destination(_ from: String, _ target: String) -> String? {
            let change = VaultChange(moved: [from: target], deleted: [], changedPaths: [from, target],
                                     canUndo: true, canRedo: false)
            return VaultFeedback(.move(from: from, to: target), result: change)?.renamedNote
        }
        XCTAssertEqual(destination("untitled-note-1.md", "Coast.md"), "Coast.md")
        XCTAssertEqual(destination("Work/Old.markdown", "Work/New.markdown"), "Work/New.markdown")
        XCTAssertNil(destination("Work/Old.md", "Inbox/New.md"))
        XCTAssertNil(destination("Old.pdf", "New.pdf"))
        XCTAssertNil(destination("Old", "New"))
        XCTAssertNil(VaultFeedback(.move(from: "Old.md", to: "New.md"), result: saved)?.renamedNote)
        XCTAssertNil(VaultFeedback(.delete(path: "Old.md"), result: saved)?.renamedNote)
    }

    private func revision(_ before: String, _ after: String) -> String? {
        VaultFeedback(.revise(path: "Entry.md", before: before, after: after), result: saved)?.key
    }
}
