import XCTest
@testable import TolariaCore

final class LocalCommitReceiptTests: XCTestCase {
    let previous = Date(timeIntervalSince1970: 2_000)

    func testCommitClearsOnlyStagedBadgesAndStillNeedsUploadAfterRestart() throws {
        var record = SyncRecord()
        record.acknowledge(0, at: previous)
        record.mark(["draft.md", "pictures/frame.png", "local.md"])
        let revision = record.pendingRevision
        record.classifyLocalFiles(["local.md"], through: revision)
        record.recordCommit("1234567890abcdef", through: revision)
        let data = try JSONEncoder().encode(record)
        let restored = try JSONDecoder().decode(SyncRecord.self, from: data)
        XCTAssertTrue(restored.pendingPaths.isEmpty)
        XCTAssertEqual(restored.localOnlyPaths, ["local.md"])
        XCTAssertEqual(restored.lastSuccess, previous)
        XCTAssertEqual(restored.lastCommitId, "12345678")
        XCTAssertEqual(restored.presentation, .committed)
        XCTAssertTrue(SyncSchedule(git: true, linked: false, autoGit: true).shouldContinue(restored))
        XCTAssertNil(restored.phase)
    }

    func testTerminationDuringFetchKeepsTheUnpublishedCommitScheduled() throws {
        var record = SyncRecord()
        record.mark(["draft.md"])
        record.recordCommit("1234567890abcdef", through: record.pendingRevision)
        record.phase = .fetch
        let data = try JSONEncoder().encode(record)
        let restored = try JSONDecoder().decode(SyncRecord.self, from: data)
        XCTAssertEqual(restored.presentation, .committed)
        XCTAssertTrue(SyncSchedule(git: true, linked: false, autoGit: true).shouldContinue(restored))
        XCTAssertNil(restored.phase)
    }

    func testCancelledUploadRetainsTheUnpublishedCommitForAutomaticRetry() {
        var record = SyncRecord()
        record.mark(["draft.md"])
        record.recordCommit("1234567890abcdef", through: record.pendingRevision)
        record.phase = .push
        record.interruptGit()
        XCTAssertEqual(record.presentation, .committed)
        XCTAssertTrue(SyncSchedule(git: true, linked: false, autoGit: true).shouldContinue(record))
        XCTAssertNil(record.phase)
        record.mark(["draft.md"])
        record.interruptGit()
        XCTAssertEqual(record.presentation, .pending)
    }

    func testRepeatEditDuringCheckpointRemainsPendingUntilTheNextCommit() {
        var record = SyncRecord()
        record.mark(["draft.md", "old.md"])
        let revision = record.pendingRevision
        record.mark(["draft.md", "next.md"])
        record.recordCommit("1234567890abcdef", through: revision)
        XCTAssertFalse(record.pending("old.md"))
        XCTAssertTrue(record.pending("draft.md"))
        XCTAssertTrue(record.pending("next.md"))
        XCTAssertEqual(record.presentation, .pending)
        XCTAssertNil(record.lastSuccess)
        record.recordCommit("5555555511111111", through: record.pendingRevision)
        XCTAssertEqual(record.presentation, .committed)
        XCTAssertTrue(record.pendingPaths.isEmpty)
    }
}
