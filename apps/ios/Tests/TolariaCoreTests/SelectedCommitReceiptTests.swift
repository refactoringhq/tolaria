import XCTest
@testable import TolariaCore

final class SelectedCommitReceiptTests: XCTestCase {
    func testSelectedCommitAcknowledgesOnlySelectedRevisionsAndPreservesAuth() {
        var record = SyncRecord()
        record.mark(["A.md", "B.md", "C.md"])
        let revision = record.pendingRevision
        record.mark(["C.md"])
        record.error = .authentication
        record.recordCommit("123456789", through: revision, including: ["A.md", "C.md"])
        XCTAssertEqual(record.pendingPaths.map(\.path), ["B.md", "C.md"])
        XCTAssertEqual(record.lastCommitId, "12345678")
        XCTAssertEqual(record.status, .pending)
        XCTAssertEqual(record.error, .authentication)
        record.recordCommit("987654321", through: record.pendingRevision)
        XCTAssertEqual(record.status, .committed)
        XCTAssertTrue(record.pendingPaths.isEmpty)
    }

    func testExternalUnselectedChangeStaysPendingEvenWithoutAnAppRevision() {
        var record = SyncRecord()
        record.mark(["A.md"])
        record.recordCommit("0123456789", through: record.pendingRevision, including: ["A.md"])
        XCTAssertTrue(record.pendingPaths.isEmpty)
        XCTAssertEqual(record.status, .pending)
    }
}
