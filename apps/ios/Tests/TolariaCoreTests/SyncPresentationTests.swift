import XCTest
@testable import TolariaCore

final class SyncPresentationTests: XCTestCase {
    func testLastSuccessNeverOverridesInterruptedOrUnpublishedWork() throws {
        let examples: [(SyncRecord.Status, SyncPresentation)] = [
            (.pending, .pending), (.committed, .committed), (.diverged, .conflict),
            (.failed, .failed), (.saveFailed, .saveFailed), (.local, .localOnly)
        ]
        for (status, expected) in examples {
            var record = previousSuccess()
            record.status = status
            XCTAssertEqual(record.presentation, expected)
            XCTAssertNotEqual(record.presentation.symbol, "checkmark.icloud")
        }
        var interrupted = previousSuccess()
        interrupted.phase = .push
        let restored = try JSONDecoder().decode(SyncRecord.self, from: JSONEncoder().encode(interrupted))
        XCTAssertEqual(restored.presentation, .pending)
        XCTAssertTrue(restored.pendingPaths.isEmpty)
    }

    func testSuccessRequiresAvailableHistoryWithoutExcludedOrPendingPaths() {
        var record = previousSuccess()
        XCTAssertEqual(record.presentation.symbol, "checkmark.icloud")
        XCTAssertEqual(SyncPresentation.snapshot(record, available: false), .unavailable)
        XCTAssertEqual(SyncPresentation.snapshot(nil, available: true), .never)
        record.mark(["New.md"])
        record.status = .synced
        XCTAssertEqual(record.presentation, .pending)
        record.acknowledge(record.pendingRevision, at: Date(), excluding: ["Image.png"])
        XCTAssertEqual(record.presentation, .localOnly)
        XCTAssertEqual(record.presentation.symbol, "icloud.slash")
    }

    func testNewEditsDoNotClearUnresolvedDivergence() {
        var record = previousSuccess()
        record.status = .diverged
        record.mark(["New.md"])
        XCTAssertEqual(record.presentation, .conflict)
        XCTAssertTrue(record.pending("New.md"))
        record.acknowledge(record.pendingRevision, at: Date())
        XCTAssertEqual(record.presentation, .synced)
    }

    private func previousSuccess() -> SyncRecord {
        var record = SyncRecord()
        record.acknowledge(0, at: Date(timeIntervalSince1970: 42))
        return record
    }
}
