import XCTest
@testable import TolariaCore

final class NoteMoveTests: XCTestCase {
    private let note = Note(path: "A.md", source: "# A\r\n[Target](B.md)\r\n", modified: .distantPast)
    private let destination = "Folder/A.md"
    private var edit: ListEdit {
        .move(NoteMove(vault: "desk", note: note, destination: destination))
    }

    func testRetryChecksSourceBytesAndDestinationAndIgnoresUnrelatedChanges() throws {
        let other = Note(path: "B.md", source: "# B\n", modified: .now)
        let library = Library(notes: [other, note])
        let changed = note.revised(source: note.source.replacingOccurrences(of: "\r\n", with: "\n"), modified: .now)
        XCTAssertThrowsError(try edit.resolve(in: "desk", library: library.replacing(changed)))
        XCTAssertThrowsError(try edit.resolve(in: "desk", library: library.removing(note)))
        XCTAssertThrowsError(try edit.resolve(in: "other", library: library))
        for path in [destination, destination.uppercased()] {
            let conflict = Note(path: path, source: "# Taken", modified: .now)
            XCTAssertThrowsError(try edit.resolve(in: "desk", library: Library(notes: [note, conflict])))
        }
        let updated = library.replacing(other.revised(source: "# New\n", modified: .now))
        guard case .submit(.move(let from, let target, nil)) = try edit.resolve(in: "desk", library: updated) else {
            return XCTFail("Missing move")
        }
        XCTAssertEqual(from, note.path)
        XCTAssertEqual(target, destination)
    }

    func testAMixedExtensionCollisionCannotRetargetALinkOnRetry() throws {
        let sibling = Note(path: "Folder/a.MARKDOWN", source: "# Prior", modified: .now)
        let caller = Note(path: "Other.md", source: "[[Folder/a]]", modified: .now)
        let library = Library(notes: [note, sibling, caller])
        XCTAssertThrowsError(try edit.resolve(in: "desk", library: library))
        let rename = ListEdit.move(NoteMove(vault: "desk", note: note, destination: "A.markdown"))
        guard case .submit = try rename.resolve(in: "desk", library: library) else {
            return XCTFail("An extension-only rename of the source must remain possible")
        }
    }

    func testRecoveryFinishesRewritingBothDirectionsAndUndoRestoresEveryByte() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let inbound = "# B\n[Source](A.md)\n"
        try fixture.save(note.path, note.source)
        try fixture.save("B.md", inbound)
        try fixture.save("Folder/Other.md", "# Other\n")
        let record = try await interrupt(fixture)
        XCTAssertFalse(fixture.exists(note.path))
        let change = try await fixture.operations.recover()
        let content = try XCTUnwrap(String(data: fixture.bytes(destination), encoding: .utf8))
        XCTAssertTrue(content.contains("../B.md"))
        XCTAssertEqual(try fixture.bytes("B.md"), Data("# B\n[Source](Folder/A.md)\n".utf8))
        let moved = Note(path: destination, source: content, modified: .now)
        try checkReceipt(change, record: record, moved: moved)
        let undone = try await fixture.operations.undo()
        XCTAssertFalse(undone.canUndo)
        XCTAssertEqual(try fixture.bytes(note.path), Data(note.source.utf8))
        XCTAssertEqual(try fixture.bytes("B.md"), Data(inbound.utf8))
        XCTAssertFalse(fixture.exists(destination))
    }

    func testOnlyTheRequestedMoveCanCompleteWhenTheSourceHasNoLinks() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let original = note.revised(source: "# A\n", modified: .now)
        try fixture.save(note.path, original.source)
        try fixture.save("Folder/Other.md", "# Other")
        let change = try await fixture.run(.move(from: original.path, to: destination))
        let moved = Note(path: destination, source: original.source, modified: .now)
        let current = Library(notes: [moved])
        let record = try XCTUnwrap(change.completedSubmission)
        let action = ListEdit.move(NoteMove(vault: "desk", note: original, destination: destination))
        let step = try action.resolve(in: "desk", library: current, accepted: record, after: change)
        guard case .finished = step else { return XCTFail("Duplicated move") }
        let other = ListEdit.move(NoteMove(vault: "desk", note: original, destination: "Wrong.md"))
        XCTAssertThrowsError(try other.resolve(in: "desk", library: current, accepted: record, after: change))
    }

    private func checkReceipt(_ change: VaultChange, record: UUID, moved: Note) throws {
        let current = Library(notes: [moved])
        let step = try edit.resolve(in: "desk", library: current, accepted: record, after: change)
        guard case .finished(let feedback) = step else { return XCTFail("Submitted a move twice") }
        XCTAssertNotNil(feedback)
        let changed = current.replacing(moved.revised(source: "# Different", modified: .now))
        let recreated = Library(notes: [moved, note])
        for invalid in [changed, recreated, Library(notes: [note])] {
            XCTAssertThrowsError(try edit.resolve(in: "desk", library: invalid, accepted: record, after: change))
        }
        XCTAssertThrowsError(try edit.resolve(in: "desk", library: recreated, accepted: record))
        XCTAssertThrowsError(try edit.resolve(in: "desk", library: current, accepted: UUID(), after: change))
    }

    private func interrupt(_ fixture: OperationFixture) async throws -> UUID {
        let broken = VaultOperations(root: fixture.root, home: fixture.home) { _ in
            throw CocoaError(.fileWriteUnknown)
        }
        let operation = VaultOperation.move(from: note.path, to: destination)
        do {
            try await broken.perform(operation, expecting: fixture.disk.snapshot(), trackSubmission: true)
            XCTFail("Expected interruption after moving the note")
            throw CocoaError(.fileWriteUnknown)
        } catch let pending as InterruptedSubmission {
            return pending.record
        }
    }
}
