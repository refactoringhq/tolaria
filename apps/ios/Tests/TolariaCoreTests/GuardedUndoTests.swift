import XCTest
@testable import TolariaCore

final class GuardedUndoTests: XCTestCase {
    private enum Interruption: Error { case stopped }
    private let path = "Notes/Lake.md"

    func testInterruptedGuardedUndoNeverLeavesAnIndependentByteOnlyIntent() throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "")
        let file = fixture.root.appending(path: path)
        let identity = try XCTUnwrap(LocalVersionIdentity(file))
        var writer = try managedWorkspaceText(fixture.root.absoluteString, home: fixture.home)
        writer.verifySingleReplay = {
            guard LocalVersionIdentity(file) == identity else { throw WorkspaceFileError.externalChange }
        }
        writer.afterStage = { stage in
            if stage == .prepared { try Data().write(to: file, options: .atomic) }
        }
        XCTAssertThrowsError(try writer.write(path, content: "Private"))
        XCTAssertNotEqual(LocalVersionIdentity(file), identity)
        XCTAssertFalse(FileManager.default.fileExists(atPath: writer.journal.path))
        let reopened = try managedWorkspaceText(fixture.root.absoluteString, home: fixture.home)
        XCTAssertFalse(try reopened.recover())
        XCTAssertEqual(try fixture.bytes(path), Data())
    }

    func testGuardedRetryUsesTheReceiptAndCannotApplyTheEditAgain() throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "New")
        let file = fixture.root.appending(path: path)
        let identity = try XCTUnwrap(LocalVersionIdentity(file))
        var writer = try managedWorkspaceText(fixture.root.absoluteString, home: fixture.home)
        writer.verifySingleReplay = {
            guard LocalVersionIdentity(file) == identity else { throw WorkspaceFileError.externalChange }
        }
        let id = UUID().uuidString
        writer.afterStage = { stage in
            if stage == .replaced { throw Interruption.stopped }
        }
        XCTAssertThrowsError(try writer.write(path, content: "Old", identifier: id))
        XCTAssertEqual(try fixture.bytes(path), Data("Old".utf8))
        try Data("New".utf8).write(to: file, options: .atomic)
        writer.afterStage = { _ in XCTFail("Already applied") }
        try writer.write(path, content: "Old", identifier: id)
        XCTAssertEqual(try fixture.bytes(path), Data("New".utf8))
    }

    func testGuardedUndoRejectsABatchBeforePublishingAnyIntent() throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "Untouched")
        var writer = try managedWorkspaceText(fixture.root.absoluteString, home: fixture.home)
        writer.verifySingleReplay = {}
        let batch = [WorkspaceTextChange(path: path, content: "A"), WorkspaceTextChange(path: "B.md", content: "B")]
        XCTAssertThrowsError(try writer.writeBatch(batch, identifier: UUID().uuidString))
        XCTAssertFalse(FileManager.default.fileExists(atPath: writer.journal.path))
        XCTAssertEqual(try fixture.bytes(path), Data("Untouched".utf8))
        XCTAssertFalse(fixture.exists("B.md"))
    }
}
