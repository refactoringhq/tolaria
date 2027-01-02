import XCTest
@testable import TolariaCore

final class SelectedFolderReceiptTests: XCTestCase {
    func testPartialFolderMoveOnlyMarksUncommittedChildrenAndRetainsLaterEdits() {
        var record = SyncRecord()
        record.mark(["Old", "New", "Newer", "Other"])
        let through = record.pendingRevision
        record.mark(["New/Reedited.md"])
        let partial: Set<String> = ["Old/A.md", "New/A.md", "Old/Reedited.md", "New/Reedited.md"]
        record.recordCommit("98765432", through: through, including: partial, remaining: ["Old/B.md", "New/B.md"])
        XCTAssertFalse(record.pending("Old/A.md"))
        XCTAssertFalse(record.pending("New/A.md"))
        XCTAssertTrue(record.pending("New/Reedited.md"))
        XCTAssertTrue(record.pending("Old/B.md"))
        XCTAssertTrue(record.pending("New/B.md"))
        XCTAssertTrue(record.pending("Newer/Anything.md"))
        XCTAssertTrue(record.pending("Other"))
        XCTAssertEqual(record.pendingPaths.first { $0.path == "New/B.md" }?.revision, through)
        XCTAssertEqual(record.status, .pending)
    }
}
