import XCTest
@testable import TolariaCore

final class TrashHistoryTests: XCTestCase {
    func testPurgeAlsoRetiresTheRedoOfAnEditToTheRestoredNote() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "A")
        try await fixture.run(.delete(path: "A.md"))
        let items = try await fixture.operations.trashItems()
        let item = try XCTUnwrap(items.first)
        try await fixture.operations.restoreTrash(item, to: item.path)
        try await fixture.run(.revision(VaultRevisionRequest(path: "A.md", before: "A", after: "Edited")))
        try await fixture.operations.undo()
        try await fixture.operations.undo()
        let purge = try await fixture.operations.purgeTrash(item)
        XCTAssertFalse(purge.canRedo)
        try await fixture.operations.redo()
        XCTAssertFalse(fixture.exists(item.path))
    }

    func testPurgePreservesRedoWhenAnIndependentNoteReusesTheOldName() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "Original")
        try await fixture.run(.delete(path: "A.md"))
        let items = try await fixture.operations.trashItems()
        let item = try XCTUnwrap(items.first)
        try await fixture.operations.restoreTrash(item, to: item.path)
        try await fixture.run(.move(from: "A.md", to: "B.md"))
        let independent = Note(path: "A.md", source: "Independent", modified: Date())
        _ = try await fixture.operations.create([independent])
        for _ in 0..<3 { try await fixture.operations.undo() }

        let purge = try await fixture.operations.purgeTrash(item)
        XCTAssertTrue(purge.canRedo)
        let change = try await fixture.operations.redo()
        XCTAssertFalse(change.canRedo)
        XCTAssertEqual(try fixture.bytes("A.md"), Data("Independent".utf8))
        XCTAssertFalse(fixture.exists("B.md"))
    }

    func testPurgingAMovedNoteKeepsTheFolderHoldingItsSibling() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "A")
        try fixture.save("B.md", "B")
        try await fixture.run(.createFolder(path: "Earlier"))
        try await fixture.run(.createFolder(path: "New"))
        try await fixture.run(.moveNotes(paths: ["A.md", "B.md"], folder: "New"))
        try await fixture.run(.delete(path: "New/A.md"))
        let items = try await fixture.operations.trashItems()
        try await fixture.operations.purgeTrash(try XCTUnwrap(items.first))
        let undo = try await fixture.operations.undo()
        XCTAssertFalse(undo.canUndo)
        XCTAssertFalse(fixture.exists("Earlier"))
        XCTAssertEqual(try fixture.bytes("New/B.md"), Data("B".utf8))
    }

    func testReplayOfLastStepNeverAdoptsAReplacementAtAnEarlierDestination() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "A")
        try fixture.save("B.md", "B")
        try await fixture.run(.createFolder(path: "New"))
        let interrupted = VaultOperations(root: fixture.root, home: fixture.home) { step in
            if step == 1 { throw CocoaError(.fileWriteUnknown) }
        }
        let move = VaultOperation.moveNotes(paths: ["A.md", "B.md"], folder: "New")
        await expectVaultError { try await interrupted.perform(move, expecting: fixture.disk.snapshot()) }
        try fixture.save("New/A.md", "Other")
        try await fixture.operations.recover()
        await expectVaultError { try await fixture.operations.undo() }
        XCTAssertEqual(try fixture.bytes("New/A.md"), Data("Other".utf8))
        XCTAssertEqual(try fixture.bytes("New/B.md"), Data("B".utf8))
        XCTAssertFalse(fixture.exists("A.md"))
        let verified = try await fixture.operations.recover()
        XCTAssertFalse(verified.resumedAction)
    }

    func testInterruptedSingleMoveCannotEditBacklinksInReplacementRoot() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "A")
        try fixture.save("Index.md", "[A](A.md)")
        let interrupted = VaultOperations(root: fixture.root, home: fixture.home) { _ in
            throw CocoaError(.fileWriteUnknown)
        }
        let move = VaultOperation.move(from: "A.md", to: "B.md")
        await expectVaultError { try await interrupted.perform(move, expecting: fixture.disk.snapshot()) }
        try FileManager.default.moveItem(at: fixture.root, to: fixture.home.appending(path: "prior"))
        try fixture.save("B.md", "A")
        try fixture.save("Index.md", "[A](A.md)")
        await expectVaultError { try await fixture.operations.recover() }
        XCTAssertEqual(try fixture.bytes("Index.md"), Data("[A](A.md)".utf8))
    }
}
