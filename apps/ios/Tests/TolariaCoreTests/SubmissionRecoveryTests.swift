import XCTest
@testable import TolariaCore

final class SubmissionRecoveryTests: XCTestCase {
    private struct Stopped: Error {}

    func testInterruptedBulkWriteReturnsItsReceiptOnlyOnce() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "# A\r\n")
        try fixture.save("B.md", "# B\n")
        let operation = VaultOperation.bulk(paths: ["B.md", "A.md"], action: .archive)
        let pending = try await interrupt(operation, in: fixture)
        let resumed = try await fixture.operations.recover()
        XCTAssertTrue(resumed.resumedAction)
        XCTAssertEqual(resumed.completedSubmission, pending.record)
        XCTAssertEqual(resumed.changedPaths, ["A.md", "B.md"])
        let idle = try await fixture.operations.recover()
        XCTAssertFalse(idle.resumedAction)
        XCTAssertNil(idle.completedSubmission)
        let undone = try await fixture.operations.undo()
        XCTAssertFalse(undone.canUndo)
        XCTAssertNil(undone.completedSubmission)
        XCTAssertEqual(try fixture.bytes("A.md"), Data("# A\r\n".utf8))
        XCTAssertEqual(try fixture.bytes("B.md"), Data("# B\n".utf8))
        let redone = try await fixture.operations.redo()
        XCTAssertNil(redone.completedSubmission)
    }

    func testRecoveryDoesNotIssueANewSubmissionWhenADeletedPathIsReused() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "# A\n")
        let pending = try await interrupt(.delete(path: "A.md"), in: fixture)
        let recovered = try await fixture.operations.recover()
        XCTAssertEqual(recovered.completedSubmission, pending.record)
        XCTAssertEqual(recovered.deleted, ["A.md"])
        try fixture.save("A.md", "# A\n")
        let next = try await fixture.operations.recover()
        XCTAssertNil(next.completedSubmission)
        XCTAssertEqual(try fixture.bytes("A.md"), Data("# A\n".utf8))
    }

    func testPreflightFailureIsNeverReportedAsAnAcceptedWrite() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        do {
            try await fixture.operations.perform(.delete(path: "No.md"), expecting: fixture.disk.snapshot(),
                                                 trackSubmission: true)
            XCTFail("Missing path accepted")
        } catch {
            XCTAssertFalse(error is InterruptedSubmission)
        }
        let idle = try await fixture.operations.recover()
        XCTAssertFalse(idle.canUndo)
        XCTAssertNil(idle.completedSubmission)
    }

    private func interrupt(_ operation: VaultOperation, in fixture: OperationFixture) async throws
        -> InterruptedSubmission {
        let broken = VaultOperations(root: fixture.root, home: fixture.home) { _ in throw Stopped() }
        do {
            try await broken.perform(operation, expecting: fixture.disk.snapshot(), trackSubmission: true)
            XCTFail("Expected interruption")
            throw Stopped()
        } catch let pending as InterruptedSubmission {
            return pending
        }
    }
}
