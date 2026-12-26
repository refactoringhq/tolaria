import XCTest
@testable import TolariaCore

final class DocumentHistoryTests: XCTestCase {
    let path = "journal.md"
    let source = "---\r\ntype: Note\r\n---\r\n# \r\n"

    func testCreateThenTypingAndUndoSurviveProcessRestart() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let note = Note(path: path, source: source, modified: Date())
        let definition = Note(path: "note.md", source: "# Note", modified: Date())
        let creation = try await fixture.operations.create([note, definition])
        XCTAssertTrue(creation.canUndo)
        XCTAssertEqual(creation.changedPaths, [path, "note.md"])
        let saved = DraftWrite(path: path, content: source + "Rain 🌧️", expected: source)
        try await fixture.disk.save(saved)
        try await fixture.disk.save(saved)
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        try await reopened.undo()
        XCTAssertEqual(try fixture.bytes(path), Data(source.utf8))
        try await reopened.undo()
        XCTAssertFalse(fixture.exists(path))
        XCTAssertFalse(fixture.exists("note.md"))
        try await reopened.redo()
        try await reopened.redo()
        XCTAssertEqual(try fixture.bytes(path), Data(saved.content.utf8))
    }

    func testSavingAnExistingDocumentClearsPriorRedoAndProtectsExternalChanges() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, source)
        try await fixture.run(.delete(path: path))
        try await fixture.operations.undo()
        let write = DraftWrite(path: path, content: "Typed", expected: source)
        let history: VaultChange = try await fixture.disk.save(write)
        XCTAssertFalse(history.canRedo)
        XCTAssertTrue(history.canUndo)
        try fixture.save(path, "External")
        await expectVaultError { _ = try await fixture.operations.undo() }
        XCTAssertEqual(try fixture.bytes(path), Data("External".utf8))
    }

    func testPristineCleanupUsesTheSameRecoverableRemovalAndChecksBytes() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let blank = Note(path: path, source: source, modified: Date())
        _ = try await fixture.operations.create([blank])
        try fixture.save(path, "External")
        await expectVaultError { _ = try await fixture.operations.discard(blank) }
        XCTAssertEqual(try fixture.bytes(path), Data("External".utf8))
        try fixture.save(path, source)
        let change = try await fixture.operations.discard(blank)
        XCTAssertEqual(change.deleted, [path])
        XCTAssertFalse(fixture.exists(path))
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(path), Data(source.utf8))
    }

    func testDefaultTypeCollisionNeverLeavesAnOrphanNote() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("note.md", "Legacy")
        let note = Note(path: path, source: source, modified: Date())
        let definition = Note(path: "note.md", source: "# Note", modified: Date())
        await expectVaultError { _ = try await fixture.operations.create([note, definition]) }
        XCTAssertFalse(fixture.exists(path))
        XCTAssertEqual(try fixture.bytes("note.md"), Data("Legacy".utf8))
    }
}
