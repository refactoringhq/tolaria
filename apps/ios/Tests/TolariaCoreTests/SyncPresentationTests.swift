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

    func testUnavailableFolderKeepsItsWarningAfterAnEditAndRelaunch() throws {
        var record = previousSuccess()
        record.recordFailure(.local, at: Date(timeIntervalSince1970: 43))
        record.mark(["Trip.md"])
        XCTAssertTrue(record.pending("Trip.md"))
        XCTAssertEqual(record.presentation, .failed)
        let bytes = try JSONEncoder().encode(record)
        var restored = try JSONDecoder().decode(SyncRecord.self, from: bytes)
        XCTAssertFalse(restored.allowsAutomaticSync)
        XCTAssertTrue(restored.presentation.needsAttention)
        restored.acknowledge(restored.pendingRevision, at: Date(timeIntervalSince1970: 44))
        XCTAssertEqual(restored.presentation, .synced)
        XCTAssertTrue(restored.allowsAutomaticSync)
    }

    func testAccountRecoveryStaysVisibleUntilRemoteSyncSucceeds() throws {
        let json = """
        {"status":"pending","phase":null,"error":"authentication","lastSuccessAt":1000,
         "lastCommitId":null,"pendingRevision":5,"pendingPaths":[{"path":"Plans.md","revision":5}]}
        """
        var record = try JSONDecoder().decode(SyncRecord.self, from: Data(json.utf8))
        XCTAssertEqual(record.presentation.rawValue, "mobile.sync.authentication")
        record.mark(["Later.md"])
        record.recordCommit("1234567890abcdef", through: 5)
        XCTAssertEqual(record.lastCommitId, "12345678")
        XCTAssertFalse(record.pending("Plans.md"))
        XCTAssertTrue(record.pending("Later.md"))
        XCTAssertFalse(record.allowsAutomaticSync)
        XCTAssertTrue(record.presentation.needsAttention)
        let bytes = try JSONEncoder().encode(record)
        var restored = try JSONDecoder().decode(SyncRecord.self, from: bytes)
        XCTAssertEqual(restored.presentation.rawValue, "mobile.sync.authentication")
        restored.acknowledge(5, at: Date(timeIntervalSince1970: 45))
        XCTAssertEqual(restored.presentation, .pending)
        XCTAssertTrue(restored.allowsAutomaticSync)
    }

    func testANewEditDuringNetworkBackoffDoesNotRequireSignInOrFolderAccess() {
        var record = previousSuccess()
        record.recordFailure(.retry, at: Date(timeIntervalSince1970: 44))
        record.mark(["Later.md"])
        XCTAssertEqual(record.presentation, .pending)
        XCTAssertTrue(record.allowsAutomaticSync)
    }

    func testConflictAndFailedSaveTakePriorityOverAccountFailure() {
        var record = previousSuccess()
        record.recordFailure(.conflict, at: Date(timeIntervalSince1970: 45))
        record.recordFailure(.authentication, at: Date(timeIntervalSince1970: 46))
        XCTAssertEqual(record.presentation, .conflict)
        record.status = .saveFailed
        XCTAssertEqual(record.presentation, .saveFailed)
    }

    func testLocalPreflightAndCommitCannotStandInForPairing() {
        var record = previousSuccess()
        record.recordFailure(.authentication, at: Date(timeIntervalSince1970: 43))
        record.mark(["Trip.md"])
        record.recordFailure(.local, at: Date(timeIntervalSince1970: 44))
        record.recordCommit("1234567890abcdef", through: record.pendingRevision)
        XCTAssertEqual(record.presentation, .authentication)
        XCTAssertFalse(record.allowsAutomaticSync)
        record.didAuthorizeGitHub()
        XCTAssertTrue(record.allowsAutomaticSync)
        XCTAssertEqual(record.presentation, .committed)
        XCTAssertEqual(record.lastSuccess, Date(timeIntervalSince1970: 42))
    }

    func testPairingDoesNotAcknowledgePendingNotesOrOtherFailures() {
        var record = previousSuccess()
        record.mark(["Trip.md"])
        record.recordFailure(.authentication, at: Date(timeIntervalSince1970: 43))
        record.didAuthorizeGitHub()
        XCTAssertEqual(record.presentation, .pending)
        XCTAssertTrue(record.pending("Trip.md"))
        XCTAssertTrue(record.allowsAutomaticSync)
        for failure in [SyncRecord.Failure.local, .conflict] {
            record.recordFailure(failure, at: Date(timeIntervalSince1970: 44))
            let before = record
            record.didAuthorizeGitHub()
            XCTAssertEqual(record, before)
        }
    }

    func testRemoteFailureAfterFetchingReplacesPreviousSignInAdvice() {
        var record = previousSuccess()
        record.recordFailure(.authentication, at: Date(timeIntervalSince1970: 43))
        record.phase = .fetch
        record.recordFailure(.local, at: Date(timeIntervalSince1970: 44))
        XCTAssertEqual(record.presentation, .failed)
        XCTAssertEqual(record.error, .local)
        XCTAssertFalse(record.allowsAutomaticSync)
    }

    private func previousSuccess() -> SyncRecord {
        var record = SyncRecord()
        record.acknowledge(0, at: Date(timeIntervalSince1970: 42))
        return record
    }
}
