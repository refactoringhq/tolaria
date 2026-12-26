import XCTest
@testable import TolariaCore

final class VaultRestoreTests: XCTestCase {
    let path = "Work/Guide.markdown"
    let source = "# Keep\n\nNo lost changes.\n"

    func testOnlyUndoOfSingleDeletionRequestsReopening() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, source)
        let removed = try await fixture.run(.delete(path: path))
        XCTAssertNil(removed.restoredNote)
        let relaunched = VaultOperations(root: fixture.root, home: fixture.home)
        let undo = try await relaunched.undo()
        XCTAssertEqual(undo.restoredNote, path)
        XCTAssertEqual(try fixture.bytes(path), Data(source.utf8))
        let redo = try await relaunched.redo()
        XCTAssertNil(redo.restoredNote)
        XCTAssertFalse(fixture.exists(path))
    }

    func testUndoOfAFolderWithOneNoteDoesNotRequestNavigation() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, source)
        try await fixture.run(.delete(path: "Work"))
        let undo = try await fixture.operations.undo()
        XCTAssertNil(undo.restoredNote)
        XCTAssertEqual(try fixture.bytes(path), Data(source.utf8))
    }

    func testUndoOfBulkDeleteAndMoveDoesNotPickAnArbitraryEditor() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, source)
        try fixture.save("Other.md", "# More\n")
        try await fixture.run(.bulk(paths: [path, "Other.md"], action: .delete))
        let batch = try await fixture.operations.undo()
        XCTAssertNil(batch.restoredNote)
        try await fixture.run(.move(from: path, to: "Relocated.md"))
        let move = try await fixture.operations.undo()
        XCTAssertNil(move.restoredNote)
        XCTAssertEqual(try fixture.bytes(path), Data(source.utf8))
    }
}
