import XCTest
@testable import TolariaCore

final class AutomaticSyncPolicyTests: XCTestCase {
    func testSyncWaitsForFormsButNotForNormalReading() {
        let reading = SyncInteraction(hasPanel: false, editingForm: false, choosingFile: false)
        XCTAssertFalse(reading.defersTransfer)
        XCTAssertTrue(SyncInteraction(hasPanel: true, editingForm: false, choosingFile: false).defersTransfer)
        XCTAssertTrue(SyncInteraction(hasPanel: false, editingForm: true, choosingFile: false).defersTransfer)
        XCTAssertTrue(SyncInteraction(hasPanel: false, editingForm: false, choosingFile: true).defersTransfer)
    }

    func testTransferFinishingUnderAnOpenFormWaitsForThatEditorOnly() {
        var refresh = DeferredEditorRefresh()
        let editor = UUID()
        refresh.deferUntilDismissal(editor)
        XCTAssertFalse(refresh.resume(editor, blocked: true))
        XCTAssertTrue(refresh.resume(editor, blocked: false))
        XCTAssertFalse(refresh.resume(editor, blocked: false))
        refresh.deferUntilDismissal(editor)
        XCTAssertFalse(refresh.resume(UUID(), blocked: false))
        XCTAssertFalse(refresh.resume(editor, blocked: false))
    }

    func testReopeningADivergedVaultStillRequiresManualReview() throws {
        var record = SyncRecord()
        record.status = .diverged
        record.error = .conflict
        let serialized = try JSONEncoder().encode(record)
        var restored = try JSONDecoder().decode(SyncRecord.self, from: serialized)
        restored.mark(["Next note.md"])
        XCTAssertFalse(restored.allowsAutomaticSync)
        restored.acknowledge(restored.pendingRevision, at: Date())
        XCTAssertTrue(restored.allowsAutomaticSync)
    }

    func testBackgroundScheduleCoversPendingPushAndNetworkRetryOnlyInAutoMode() {
        let manual = SyncSchedule(git: true, linked: false, autoGit: false)
        let automatic = SyncSchedule(git: true, linked: false, autoGit: true)
        var record = SyncRecord()
        record.status = .committed
        XCTAssertFalse(manual.shouldContinue(record))
        XCTAssertTrue(automatic.shouldContinue(record))
        record.status = .failed
        record.error = .authentication
        XCTAssertFalse(automatic.shouldContinue(record))
        record.error = .retry
        XCTAssertTrue(automatic.shouldContinue(record))
        record.acknowledge(record.pendingRevision, at: Date())
        XCTAssertFalse(automatic.shouldContinue(record))
    }

    func testFolderTransportFailuresAreDistinguishedFromPermanentAndUnsafeStates() {
        XCTAssertEqual(SyncRecord.Failure.folder(URLError(.networkConnectionLost)), .retry)
        XCTAssertEqual(SyncRecord.Failure.folder(CocoaError(.fileReadNoPermission)), .local)
        XCTAssertEqual(SyncRecord.Failure.folder(WorkspaceFileError.coordinationFailed), .retry)
        XCTAssertEqual(SyncRecord.Failure.folder(WorkspaceFileError.symbolicLink), .local)
        XCTAssertEqual(SyncRecord.Failure.folder(LinkedWorkspaceError.invalidState), .local)
        XCTAssertEqual(SyncRecord.Failure.folder(LinkedWorkspaceError.conflict), .conflict)
    }
}
