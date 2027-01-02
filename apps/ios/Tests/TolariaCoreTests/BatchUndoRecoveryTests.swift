import XCTest
@testable import TolariaCore

final class BatchUndoRecoveryTests: XCTestCase {
    func testInterruptedUndoWithLateConflictLeavesAllLinksAndMovedFilesIntact() async throws {
        for links in [false, true] {
            let fixture = try OperationFixture()
            defer { try? fixture.close() }
            try await moveNotes(in: fixture, withLinks: links)
            let moved = try snapshot(fixture)
            try await interruptUndo(in: fixture)
            try fixture.save("A.md", "External")
            let recovered = try await fixture.operations.recover()
            XCTAssertTrue(recovered.canUndo)
            XCTAssertFalse(recovered.canRedo)
            XCTAssertTrue(recovered.moved.isEmpty)
            XCTAssertEqual(try snapshot(fixture), moved)
            XCTAssertFalse(fixture.exists("B.md"))
            XCTAssertEqual(try fixture.bytes("A.md"), Data("External".utf8))
            let reopened = try await fixture.disk.snapshot()
            XCTAssertEqual(reopened.files.count, 4)
            try FileManager.default.removeItem(at: fixture.root.appending(path: "A.md"))
            try await fixture.operations.undo()
            XCTAssertEqual(try fixture.bytes("A.md"), Data("First".utf8))
            XCTAssertEqual(try fixture.bytes("B.md"), Data((links ? "[Index](New/Index.md)" : "Second").utf8))
            XCTAssertEqual(try fixture.bytes("New/Index.md"), Data((links ? "[[B]]" : "Index").utf8))
            try await fixture.operations.redo()
            XCTAssertEqual(try snapshot(fixture), moved)
        }
    }

    func testInterruptedUndoRollbackCannotResumeInTheWrongDirection() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try await moveNotes(in: fixture, withLinks: true)
        let moved = try snapshot(fixture)
        try await interruptUndo(in: fixture)
        try fixture.save("A.md", "External")
        let recovery = VaultOperations(root: fixture.root, home: fixture.home) { _ in
            if fixture.exists("New/B.md") { throw CocoaError(.fileWriteUnknown) }
        }
        do {
            try await recovery.recover()
            XCTFail("Expected interruption during rollback")
        } catch CocoaError.fileWriteUnknown {}
        try FileManager.default.removeItem(at: fixture.root.appending(path: "A.md"))
        let result = try await fixture.operations.recover()
        XCTAssertTrue(result.canUndo)
        XCTAssertEqual(try snapshot(fixture), moved)
        XCTAssertFalse(fixture.exists("B.md"))
    }

    func testMatchingBytesAtAReusedPathDoNotAuthorizeUndoRollback() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try await moveNotes(in: fixture, withLinks: false)
        try await interruptUndo(in: fixture)
        let original = fixture.root.appending(path: "B.md")
        try FileManager.default.moveItem(at: original, to: fixture.home.appending(path: "Previous"))
        try fixture.save("B.md", "Second")
        try fixture.save("A.md", "External")
        do {
            try await fixture.operations.recover()
            XCTFail("Moved an unrelated replacement")
        } catch WorkspaceFileError.externalChange {}
        XCTAssertEqual(try fixture.bytes("B.md"), Data("Second".utf8))
        XCTAssertFalse(fixture.exists("New/B.md"))
    }

    private func moveNotes(in fixture: OperationFixture, withLinks: Bool) async throws {
        try fixture.save("A.md", "First")
        try fixture.save("B.md", withLinks ? "[Index](New/Index.md)" : "Second")
        try fixture.save("New/Index.md", withLinks ? "[[B]]" : "Index")
        try await fixture.run(.moveNotes(paths: ["A.md", "B.md"], folder: "New"))
    }

    private func snapshot(_ fixture: OperationFixture) throws -> [Data] {
        try ["New/A.md", "New/B.md", "New/Index.md"].map(fixture.bytes)
    }

    private func interruptUndo(in fixture: OperationFixture) async throws {
        let interrupted = VaultOperations(root: fixture.root, home: fixture.home) { _ in
            if fixture.exists("B.md") { throw CocoaError(.fileWriteUnknown) }
        }
        do {
            try await interrupted.undo()
            XCTFail("Expected interruption after returning B")
        } catch CocoaError.fileWriteUnknown {}
        XCTAssertTrue(fixture.exists("B.md"))
        XCTAssertTrue(fixture.exists("New/A.md"))
    }
}
