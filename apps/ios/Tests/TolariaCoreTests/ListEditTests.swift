import XCTest
@testable import TolariaCore

final class ListEditTests: XCTestCase {
    private let first = Note(path: "A.md", source: "# Caf\u{e9}\r\n", modified: .distantPast)
    private let second = Note(path: "B.md", source: "# B\n", modified: .distantPast)
    private var target: ListAdmission { ListAdmission(vault: "desk", notes: [second, first]) }
    private var library: Library { Library(notes: target.notes) }

    func testEveryTargetMustStillMatchButUnrelatedChangesAreAllowed() throws {
        let other = Note(path: "Z.md", source: "# More", modified: .now)
        let changed = first.revised(source: "# Cafe\u{301}\r\n", modified: .now)
        for action in [VaultBulkAction.organize, .archive, .restore] {
            let edit = ListEdit.bulk(target, action)
            XCTAssertThrowsError(try edit.resolve(in: "desk", library: library.replacing(changed)))
            XCTAssertThrowsError(try edit.resolve(in: "desk", library: library.removing(second)))
            XCTAssertThrowsError(try edit.resolve(in: "elsewhere", library: library))
            let step = try edit.resolve(in: "desk", library: Library(notes: target.notes + [other]))
            guard case .submit(.bulk(let paths, let operation)) = step else { return XCTFail("No batch") }
            XCTAssertEqual(paths, ["B.md", "A.md"])
            XCTAssertEqual(operation, action)
        }
    }

    func testInvalidHeadersAndUnconfirmedDeletesAreRejectedBeforeWriting() {
        let broken = second.revised(source: "---\nmissing: end\n", modified: .now)
        let admission = ListAdmission(vault: "desk", notes: [first, broken])
        let edit = ListEdit.bulk(admission, .archive)
        XCTAssertThrowsError(try edit.resolve(in: "desk", library: library.replacing(broken))) { error in
            guard case NotePropertyError.invalidHeader = error else { return XCTFail("Expected invalid metadata") }
        }
        let unsafe = ListEdit.bulk(target, .delete)
        XCTAssertThrowsError(try unsafe.resolve(in: "desk", library: library))
    }

    func testAnAcceptedWriteCannotRepeatAfterTheOriginalBytesReappear() {
        let flag = FlagEdit(vault: "desk", note: first, key: "_organized", enabled: true)
        for edit in [ListEdit.flag(flag), .bulk(target, .organize), .delete(target)] {
            let record = UUID()
            XCTAssertThrowsError(try edit.resolve(in: "desk", library: library, accepted: record))
            let unrelated = receipt(UUID())
            XCTAssertThrowsError(try edit.resolve(in: "desk", library: library, accepted: record, after: unrelated))
            let reset = receipt(record)
            XCTAssertThrowsError(try edit.resolve(in: "desk", library: library, accepted: record, after: reset))
        }
    }

    func testConfirmedDeletionCanResumeButCannotDeleteAReplacement() throws {
        let edit = ListEdit.delete(target)
        guard case .submit(.bulk(let paths, .delete)) = try edit.resolve(in: "desk", library: library) else {
            return XCTFail("Expected confirmed deletion")
        }
        XCTAssertEqual(paths, ["B.md", "A.md"])
        let record = UUID()
        let change = receipt(record, deleting: true)
        let empty = Library(notes: [])
        let step = try edit.resolve(in: "desk", library: empty, accepted: record, after: change)
        guard case .finished(let feedback) = step else { return XCTFail("Resubmitted the deletion") }
        XCTAssertEqual(feedback?.key, "mobile.workspace.action.deleted")
        XCTAssertThrowsError(try edit.resolve(in: "desk", library: library, accepted: record, after: change))
    }

    func testARefreshFailureAfterCommitCanOnlyAcknowledgeTheExactLatestWrite() throws {
        let record = UUID()
        let edit = ListEdit.bulk(target, .organize)
        var committed = receipt(record)
        committed.resumedAction = false
        let saved = try target.notes.map { note in
            note.revised(source: try note.setting("_organized", to: "true"), modified: .now)
        }
        let current = Library(notes: saved)
        let step = try edit.resolve(in: "desk", library: current, accepted: record, after: committed)
        guard case .finished(let feedback) = step else { return XCTFail("Repeated a committed edit") }
        XCTAssertEqual(feedback?.key, "mobile.workspace.action.organized")
        XCTAssertThrowsError(try edit.resolve(in: "desk", library: current, accepted: record, after: receipt(UUID())))
        let partial = current.replacing(first)
        XCTAssertThrowsError(try edit.resolve(in: "desk", library: partial, accepted: record, after: committed))
    }

    func testInterruptedBulkWriteFinishesOnceAndUndoRestoresEveryByte() async throws {
        for action in [VaultBulkAction.organize, .archive, .restore] {
            try await roundTrip(action)
        }
    }

    private func roundTrip(_ action: VaultBulkAction) async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let originals = try target.notes.map { note in
            let content = try action == .restore ? note.setting("_archived", to: "true") : note.source
            try fixture.save(note.path, content)
            return note.revised(source: content, modified: .now)
        }
        let admission = ListAdmission(vault: "desk", notes: originals)
        let edit = ListEdit.bulk(admission, action)
        let step = try edit.resolve(in: "desk", library: Library(notes: originals))
        guard case .submit(let operation) = step else { return XCTFail("Missing operation") }
        let crash = VaultOperations(root: fixture.root, home: fixture.home) { _ in throw CocoaError(.fileWriteUnknown) }
        do {
            try await crash.perform(operation, expecting: fixture.disk.snapshot(), trackSubmission: true)
            XCTFail("Expected an interruption")
        } catch let pending as InterruptedSubmission {
            let change = try await fixture.operations.recover()
            let notes = try originals.map { note in
                let text = try XCTUnwrap(String(data: fixture.bytes(note.path), encoding: .utf8))
                return note.revised(source: text, modified: .now)
            }
            let next = try edit.resolve(in: "desk", library: Library(notes: notes),
                                        accepted: pending.record, after: change)
            guard case .finished(let feedback) = next else { return XCTFail("Repeated a batch") }
            XCTAssertNotNil(feedback)
            let undone = try await fixture.operations.undo()
            XCTAssertFalse(undone.canUndo)
            for note in originals { XCTAssertEqual(try fixture.bytes(note.path), Data(note.source.utf8)) }
        }
    }

    private func receipt(_ record: UUID, deleting: Bool = false) -> VaultChange {
        VaultChange(moved: [:], deleted: deleting ? ["A.md", "B.md"] : [],
                    changedPaths: ["A.md", "B.md"], canUndo: true, canRedo: false,
                    resumedAction: true, completedSubmission: record)
    }
}
