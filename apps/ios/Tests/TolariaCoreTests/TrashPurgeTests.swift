import XCTest
@testable import TolariaCore

final class TrashPurgeTests: XCTestCase {
    func testPurgingLastNoteKeepsTheOriginalFolderAndItsAttachmentUndoable() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let picture = Data([0, 3, 11, 100, 255])
        try fixture.save("Trip/A.md", "# A")
        try fixture.save("Trip/photo.jpg", picture)
        try await fixture.run(.delete(path: "Trip"))
        let trashed = try await fixture.operations.trashItems()
        let item = try XCTUnwrap(trashed.first)
        let change = try await fixture.operations.purgeTrash(item)
        XCTAssertTrue(change.canUndo)
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        try await reopened.undo()
        XCTAssertFalse(fixture.exists(item.path))
        XCTAssertEqual(try fixture.bytes("Trip/photo.jpg"), picture)
        try await reopened.redo()
        let empty = try await reopened.trashItems()
        XCTAssertTrue(empty.isEmpty)
        try await reopened.undo()
        XCTAssertEqual(try fixture.bytes("Trip/photo.jpg"), picture)
        XCTAssertFalse(fixture.exists(item.path))
    }

    func testUndoAndRedoExcludePurgedChildAndKeepRemainingNote() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("Trip/Sub/A.md", "A")
        try fixture.save("Trip/B.md", "B")
        try await fixture.run(.delete(path: "Trip"))
        let entries = try await fixture.operations.trashItems()
        let child = try XCTUnwrap(entries.first { $0.path == "Trip/Sub/A.md" })
        try await fixture.operations.purgeTrash(child)
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes("Trip/B.md"), Data("B".utf8))
        XCTAssertFalse(fixture.exists(child.path))
        try await fixture.operations.redo()
        let remaining = try await fixture.operations.trashItems()
        XCTAssertEqual(remaining.map(\.path), ["Trip/B.md"])
        try await fixture.operations.restoreTrash(try XCTUnwrap(remaining.first), to: "B.md")
        XCTAssertEqual(try fixture.bytes("B.md"), Data("B".utf8))
    }
}
