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

    @MainActor
    func testInterruptedConflictSurvivesBackupRecoveryAndAnEditBeforeLoading() async throws {
        let fixture = try VaultStorageFixture(self)
        let files = MobilePreferences(home: fixture.home)
        let file = "Documents/.tolaria-mobile-config/sync-history.json"
        let ledger = """
        {"travel":{"status":"diverged","phase":"fetch","error":null,
         "lastSuccessAt":1000,"lastFailureAt":2000,"lastCommitId":"01234567",
         "pendingRevision":5,"pendingPaths":[{"path":"Plans.md","revision":5}]}}
        """
        try fixture.write(ledger, to: file + ".backup")
        let history = SyncHistory(files: files)
        history.patch("travel") { $0.mark(["New.md"]) }
        await history.restore()
        try await history.persist()
        let persisted = try await files.readHistory()
        let restored = try XCTUnwrap(persisted["travel"])
        XCTAssertNil(restored.phase)
        XCTAssertEqual(restored.presentation, .conflict)
        XCTAssertFalse(restored.allowsAutomaticSync)
        XCTAssertEqual(restored.lastSuccessAt, 1000)
        XCTAssertEqual(restored.lastFailureAt, 2000)
        XCTAssertEqual(restored.lastCommitId, "01234567")
        XCTAssertEqual(restored.pendingPaths, [PendingPath(path: "Plans.md", revision: 5),
                                               PendingPath(path: "New.md", revision: 6)])
    }

    func testCancelledRetryAndLocalCommitCannotResolveAConflict() throws {
        var record = SyncRecord()
        record.mark(["Plans.md"])
        record.status = .diverged
        record.phase = .checkpoint
        record.interruptGit()
        XCTAssertNil(record.phase)
        XCTAssertFalse(record.allowsAutomaticSync)
        record.mark(["Later.md"])
        record.recordCommit("0123456789abcdef", through: 1)
        XCTAssertEqual(record.lastCommitId, "01234567")
        XCTAssertEqual(record.pendingPaths.map(\.path), ["Later.md"])
        XCTAssertEqual(record.presentation, .conflict)
        record.phase = .fetch
        var restored = try JSONDecoder().decode(SyncRecord.self, from: JSONEncoder().encode(record))
        XCTAssertFalse(restored.allowsAutomaticSync)
        restored.acknowledge(1, at: Date(timeIntervalSince1970: 10))
        XCTAssertTrue(restored.allowsAutomaticSync)
        XCTAssertEqual(restored.presentation, .pending)
        XCTAssertTrue(restored.pending("Later.md"))
    }

    func testLegacyConflictAndInterruptedSaveFailureRemainVisible() throws {
        var record = SyncRecord()
        record.status = .pending
        record.error = .conflict
        let restored = try JSONDecoder().decode(SyncRecord.self, from: JSONEncoder().encode(record))
        XCTAssertEqual(restored.presentation, .conflict)
        record.status = .saveFailed
        record.error = nil
        record.phase = .checkpoint
        record.interruptGit()
        XCTAssertFalse(record.allowsAutomaticSync)
        XCTAssertEqual(record.presentation, .saveFailed)
    }

    func testRetryFailureRecordsTheLatestErrorWithoutDismissingReview() throws {
        let automatic = SyncSchedule(git: true, linked: false, autoGit: true)
        var record = SyncRecord()
        record.mark(["Plans.md"])
        record.recordFailure(.conflict, at: Date(timeIntervalSince1970: 1))
        record.phase = .fetch
        record.recordFailure(.retry, at: Date(timeIntervalSince1970: 2))
        XCTAssertNil(record.phase)
        XCTAssertEqual(record.lastFailureAt, 2000)
        XCTAssertEqual(record.error, .retry)
        let restored = try JSONDecoder().decode(SyncRecord.self, from: JSONEncoder().encode(record))
        XCTAssertEqual(restored.presentation, .conflict)
        XCTAssertFalse(automatic.shouldContinue(restored))
        record.acknowledge(record.pendingRevision, at: Date(timeIntervalSince1970: 3))
        record.recordFailure(.retry, at: Date(timeIntervalSince1970: 4))
        XCTAssertTrue(automatic.shouldContinue(record))
    }

    func testOlderFailureWithConflictErrorStillRequiresReviewAfterRetryOrCommit() throws {
        for phase in ["null", "\"fetch\""] {
            let legacy = """
            {"status":"failed","error":"conflict","phase":\(phase),"lastSuccessAt":1000,"lastCommitId":null}
            """
            var record = try JSONDecoder().decode(SyncRecord.self, from: Data(legacy.utf8))
            XCTAssertEqual(record.presentation, .conflict)
            XCTAssertNil(record.phase)
            XCTAssertTrue(record.restores(as: record))
            record.recordCommit("12345678", through: 0)
            XCTAssertFalse(record.allowsAutomaticSync)
            record.recordFailure(.retry, at: Date(timeIntervalSince1970: 2))
            XCTAssertEqual(record.presentation, .conflict)
            XCTAssertFalse(record.allowsAutomaticSync)
        }
    }

    @MainActor
    func testAutomaticSyncWaitsForReadableHistoryEvenForAnUnknownVault() async throws {
        let fixture = try VaultStorageFixture(self)
        let history = SyncHistory(files: MobilePreferences(home: fixture.home))
        XCTAssertFalse(history.allowsAutomaticSync(in: "travel"))
        let path = "Documents/.tolaria-mobile-config/sync-history.json"
        try fixture.write("{invalid", to: path)
        await history.restore()
        XCTAssertTrue(history.failed)
        XCTAssertFalse(history.allowsAutomaticSync(in: "travel"))
        try fixture.write("{}", to: path)
        await history.restore()
        XCTAssertTrue(history.allowsAutomaticSync(in: "travel"))
        history.patch("travel") { $0.status = .diverged }
        await history.flush()
        XCTAssertFalse(history.allowsAutomaticSync(in: "travel"))
        XCTAssertTrue(history.allowsAutomaticSync(in: "desk"))
    }
}
