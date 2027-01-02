import XCTest
@testable import TolariaCore

final class BatchMoveRecoveryTests: XCTestCase {
    private let sources = ["A.md", "B.md"]
    private var move: VaultOperation { .moveNotes(paths: sources, folder: "New") }

    private func populate(_ fixture: OperationFixture) throws {
        try fixture.save("A.md", "First")
        try fixture.save("B.md", "Second")
        try fixture.save("New/Index.md", "[A](../A.md) [B](../B.md)")
    }

    private func interrupt(_ fixture: OperationFixture) async throws {
        let interrupted = VaultOperations(root: fixture.root, home: fixture.home) { _ in
            throw CocoaError(.fileWriteUnknown)
        }
        do {
            try await interrupted.perform(move, expecting: fixture.disk.snapshot(), trackSubmission: true)
            XCTFail("Expected interruption after the first transfer")
        } catch is InterruptedSubmission {}
        XCTAssertFalse(fixture.exists("A.md"))
        XCTAssertTrue(fixture.exists("New/A.md"))
        XCTAssertTrue(fixture.exists("B.md"))
    }

    private func assertReverted(_ fixture: OperationFixture) throws {
        XCTAssertEqual(try fixture.bytes("A.md"), Data("First".utf8))
        XCTAssertEqual(try fixture.bytes("B.md"), Data("Second".utf8))
        XCTAssertEqual(try fixture.bytes("New/Index.md"), Data("[A](../A.md) [B](../B.md)".utf8))
        XCTAssertFalse(fixture.exists("New/A.md"))
        XCTAssertEqual(try fixture.bytes("New/B.md"), Data("External".utf8))
    }

    func testLateCollisionReversesOnlyVerifiedTransfersAndUnblocksHistory() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try populate(fixture)
        try await fixture.run(.createFolder(path: "Earlier"))
        try await interrupt(fixture)
        try fixture.save("New/B.md", "External")
        let recovered = try await fixture.operations.recover()
        XCTAssertNil(recovered.completedSubmission)
        XCTAssertTrue(recovered.moved.isEmpty)
        try assertReverted(fixture)
        try await fixture.operations.undo()
        XCTAssertFalse(fixture.exists("Earlier"))
        try await fixture.run(.createFolder(path: "Later"))
        XCTAssertTrue(fixture.exists("Later"))
    }

    func testInterruptedReversalNeverResumesAnAbortedMove() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try populate(fixture)
        try await interrupt(fixture)
        try fixture.save("New/B.md", "External")
        let interrupted = VaultOperations(root: fixture.root, home: fixture.home) { step in
            if step == 0, fixture.exists("A.md") { throw CocoaError(.fileWriteUnknown) }
        }
        do {
            try await interrupted.recover()
            XCTFail("Expected interruption during rollback")
        } catch CocoaError.fileWriteUnknown {}
        try assertReverted(fixture)
        try FileManager.default.removeItem(at: fixture.root.appending(path: "New/B.md"))
        let recovered = try await fixture.operations.recover()
        XCTAssertNil(recovered.completedSubmission)
        XCTAssertFalse(recovered.canUndo)
        XCTAssertTrue(fixture.exists("A.md"))
        XCTAssertFalse(fixture.exists("New/A.md"))
        XCTAssertFalse(fixture.exists("New/B.md"))
    }

    func testLiveCollisionReturnsAConflictInsteadOfAnUnrecoverableSubmission() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try populate(fixture)
        let writer = VaultOperations(root: fixture.root, home: fixture.home) { _ in
            if !fixture.exists("New/B.md") { try fixture.save("New/B.md", "External") }
        }
        do {
            try await writer.perform(move, expecting: fixture.disk.snapshot(), trackSubmission: true)
            XCTFail("Accepted conflicting move")
        } catch CocoaError.fileWriteFileExists {}
        try assertReverted(fixture)
        let result = try await fixture.operations.recover()
        XCTAssertFalse(result.resumedAction)
        XCTAssertFalse(result.canUndo)
    }

    func testFailedRedoPreservesTheRedoStackAndTheExternalFile() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try populate(fixture)
        try await fixture.run(move)
        try await fixture.operations.undo()
        let interrupted = VaultOperations(root: fixture.root, home: fixture.home) { _ in
            throw CocoaError(.fileWriteUnknown)
        }
        do {
            try await interrupted.redo()
            XCTFail("Expected interruption after the first transfer")
        } catch CocoaError.fileWriteUnknown {}
        try fixture.save("New/B.md", "External")
        let result = try await fixture.operations.recover()
        XCTAssertTrue(result.canRedo)
        try assertReverted(fixture)
        try FileManager.default.removeItem(at: fixture.root.appending(path: "New/B.md"))
        let redone = try await fixture.operations.redo()
        XCTAssertEqual(redone.moved.count, 2)
    }

    func testIdenticalReplacementCannotBeRolledBackIntoAnOriginalPath() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try populate(fixture)
        try await interrupt(fixture)
        let moved = fixture.root.appending(path: "New/A.md")
        let original = fixture.home.appending(path: "original")
        try FileManager.default.moveItem(at: moved, to: original)
        try fixture.save("New/A.md", "First")
        try fixture.save("New/B.md", "External")
        do {
            try await fixture.operations.recover()
            XCTFail("Reversed an unrelated replacement")
        } catch WorkspaceFileError.externalChange {}
        XCTAssertFalse(fixture.exists("A.md"))
        XCTAssertEqual(try fixture.bytes("New/A.md"), Data("First".utf8))
        XCTAssertEqual(try fixture.bytes("New/B.md"), Data("External".utf8))
    }

    func testSwappedRootCannotAdoptPendingMoveOrUndoEvenWithIdenticalBytes() async throws {
        for pending in [true, false] {
            let fixture = try OperationFixture()
            defer { try? fixture.close() }
            try populate(fixture)
            if pending { try await interrupt(fixture) } else { try await fixture.run(move) }
            let original = fixture.home.appending(path: "previous")
            try FileManager.default.moveItem(at: fixture.root, to: original)
            try FileManager.default.copyItem(at: original, to: fixture.root)
            do {
                if pending { try await fixture.operations.recover() } else { try await fixture.operations.undo() }
                XCTFail("Applied a prior vault's move")
            } catch WorkspaceFileError.externalChange {}
            XCTAssertFalse(fixture.exists("A.md"))
            XCTAssertTrue(fixture.exists("New/A.md"))
            XCTAssertEqual(fixture.exists("B.md"), pending)
            XCTAssertEqual(fixture.exists("New/B.md"), !pending)
        }
    }
}
