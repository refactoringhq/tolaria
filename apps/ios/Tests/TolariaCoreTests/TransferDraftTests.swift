import XCTest
@testable import TolariaCore

final class TransferDraftTests: XCTestCase {
    let path = "Notes.md"

    func testOlderClearCannotHideARedoBeforeTheNextUndo() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "Before")
        let session = UUID()
        var pending = TransferDraft.Pending()
        pending.beginWrite()
        try await fixture.disk.deferWrite(path: path, original: "Before", text: "After", session: session)
        let first = try XCTUnwrap(pending.version)
        try await fixture.disk.clearDeferred(session: session)

        // Redo queues a write before the editor resumes from the first Undo.
        pending.beginWrite()
        try await fixture.disk.deferWrite(path: path, original: "Before", text: "After", session: session)
        pending.didClear(first)

        // Undo once more, then reopen. There must be no draft to replay.
        if let latest = pending.version {
            try await fixture.disk.clearDeferred(session: session)
            pending.didClear(latest)
        }
        XCTAssertFalse(pending.exists)
        let opening = try await reopen(fixture)
        XCTAssertEqual(opening.snapshot.files.first?.source, "Before")
        XCTAssertTrue(opening.change.changedPaths.isEmpty)
    }

    func testDeferredTypingSurvivesProcessExitWithoutChangingTheWorkingTreeDuringSync() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "Before")
        let session = UUID()
        try await fixture.disk.deferWrite(path: path, original: "Before", text: "One", session: session)
        try await fixture.disk.deferWrite(path: path, original: "Before", text: "Two", session: session)
        XCTAssertEqual(try fixture.bytes(path), Data("Before".utf8))
        let opening = try await reopen(fixture)
        XCTAssertEqual(opening.snapshot.files.first?.source, "Two")
        XCTAssertTrue(opening.change.changedPaths.contains(path))
        let again = try await reopen(fixture)
        XCTAssertTrue(again.change.changedPaths.isEmpty)
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(path), Data("Before".utf8))
    }

    func testIncomingVersionAndLocalTypingSurviveAsDistinctFiles() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "Before")
        try await fixture.disk.deferWrite(path: path, original: "Before", text: "Typed", session: UUID())
        try fixture.save(path, "Incoming")
        let opening = try await reopen(fixture)
        XCTAssertEqual(try fixture.bytes(path), Data("Incoming".utf8))
        let copy = try XCTUnwrap(opening.snapshot.files.first { $0.source == "Typed" })
        let protection = try VaultUploadProtection(root: fixture.root, home: fixture.home)
        XCTAssertTrue(try protection.paths().contains(copy.path))
        XCTAssertTrue(opening.change.changedPaths.contains(copy.path))
        let again = try await reopen(fixture)
        XCTAssertEqual(again.snapshot.files.count, 2)
    }

    func testUnrelatedSessionCannotReplaceOrClearDeferredBytes() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "Before")
        let session = UUID()
        try await fixture.disk.deferWrite(path: path, original: "Before", text: "Typed", session: session)
        await expectVaultError {
            try await fixture.disk.deferWrite(path: path, original: "Before", text: "Wrong", session: UUID())
        }
        await expectVaultError { try await fixture.disk.clearDeferred(session: UUID()) }
        try await fixture.disk.clearDeferred(session: session)
        let opening = try await reopen(fixture)
        XCTAssertEqual(opening.snapshot.files.first?.source, "Before")
    }

    func testConflictAfterTransferRestoresOnlyTheLatestLocalVersionOnce() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "Remote")
        let session = UUID()
        let disk = fixture.disk
        try await disk.deferWrite(path: path, original: "Initial", text: "During sync", session: session)
        let stale = DraftWrite(path: path, content: "During sync", expected: "Initial")
        await expectVaultError { _ = try await disk.save(stale) }
        try await disk.deferWrite(path: path, original: "Initial", text: "After failure", session: session)
        let result = try await reopen(fixture)
        XCTAssertEqual(result.snapshot.files.compactMap(\.source).sorted(), ["After failure", "Remote"])
        let again = try await reopen(fixture)
        XCTAssertEqual(again.snapshot.files.count, 2)
    }

    func testTypingDuringFinalSaveAdvancesOnlyTheConfirmedBaseline() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "A")
        let disk = fixture.disk
        let session = UUID()
        try await disk.deferWrite(path: path, original: "A", text: "B", session: session)
        await expectVaultError {
            try await disk.deferWrite(path: path, original: "Unexpected", text: "C", session: session)
        }
        try await disk.save(DraftWrite(path: path, content: "B", expected: "A"))
        try await disk.deferWrite(path: path, original: "B", text: "C", session: session)
        let opening = try await reopen(fixture)
        XCTAssertEqual(opening.snapshot.files.compactMap(\.source), ["C"])
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(path), Data("B".utf8))
    }

    func testResumeDeferredPreservesRecoveryMetadataAcrossAllPaths() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "Before")
        let revision = VaultRevision(literal: VaultRevisionRequest(path: "Old.md", before: "A", after: "B"))
        let readback = ListNoteReadback(revision, undo: false)
        let prior = VaultChange(
            moved: ["Old.md": "New.md"], deleted: ["Gone.md"], changedPaths: ["Old.md", "New.md"],
            canUndo: false, canRedo: true, preferencesUpdated: true, restoredNote: "Restored.md",
            recoveredStorage: true, resumedAction: true, singleRevision: revision,
            submittedFlags: [revision], noteRemovalPaths: ["Gone.md"], localFlags: [readback]
        )

        // Matching baseline saves cleanly while preserving all prior recovery metadata.
        try await fixture.disk.deferWrite(path: path, original: "Before", text: "After", session: UUID())
        let saved = try await fixture.disk.resumeDeferred(after: prior)
        assertPreservedRecovery(saved, expectedPaths: ["Old.md", "New.md", path], canUndo: true, canRedo: false)

        // Already-matching disk bytes preserve metadata without losing recovery flags.
        try await fixture.disk.deferWrite(path: path, original: "Before", text: "After", session: UUID())
        let matched = try await fixture.disk.resumeDeferred(after: prior)
        assertPreservedRecovery(matched, expectedPaths: ["Old.md", "New.md", path], canUndo: false, canRedo: true)

        // Diverged disk bytes rescue a copy while preserving prior recovery metadata.
        let rescueSession = UUID()
        try await fixture.disk.deferWrite(path: path, original: "Stale", text: "Typed", session: rescueSession)
        let rescued = try await fixture.disk.resumeDeferred(after: prior)
        let copy = "recovered-\(rescueSession.uuidString.lowercased()).md"
        assertPreservedRecovery(rescued, expectedPaths: ["Old.md", "New.md", copy], canUndo: false, canRedo: true)
    }

    func testPostJournalExternalEditDuringResumeCleansJournalAndRescuesOnce() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "Before")
        let session = UUID()
        let target = path
        try await fixture.disk.deferWrite(path: target, original: "Before", text: "Local", session: session)

        // Simulate an external edit arriving after WorkspaceTextRecovery writes its journal.
        let change = try await fixture.disk.resumeDeferred(after: VaultChange(
            moved: [:], deleted: [], changedPaths: [], canUndo: false, canRedo: false
        ), afterStage: { stage in
            if stage == .published { try fixture.save(target, "External") }
        })
        let expectedCopy = "recovered-\(session.uuidString.lowercased()).md"
        XCTAssertEqual(change.changedPaths, [expectedCopy])
        XCTAssertEqual(try fixture.bytes(target), Data("External".utf8))
        XCTAssertEqual(try fixture.bytes(expectedCopy), Data("Local".utf8))

        // Reopening must succeed with zero journal/history remnants and no second rescue copy.
        let opening = try await reopen(fixture)
        XCTAssertTrue(opening.change.changedPaths.isEmpty)
        XCTAssertEqual(opening.snapshot.files.map(\.path).sorted(), [target, expectedCopy].sorted())
    }

    func testPostJournalExternalEditMatchingDraftAvoidsDuplicateRescue() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "Before")
        let session = UUID()
        let target = path
        try await fixture.disk.deferWrite(path: target, original: "Before", text: "Same", session: session)

        let change = try await fixture.disk.resumeDeferred(after: VaultChange(
            moved: [:], deleted: [], changedPaths: [], canUndo: false, canRedo: false
        ), afterStage: { stage in
            if stage == .published {
                try fixture.save(target, "Same")
                throw WorkspaceFileError.externalChange
            }
        })
        XCTAssertFalse(change.canUndo)
        XCTAssertEqual(change.changedPaths, [target])
        let opening = try await reopen(fixture)
        XCTAssertEqual(opening.snapshot.files.map(\.path), [target])
        XCTAssertEqual(try fixture.bytes(target), Data("Same".utf8))
    }

    func testKeepBothRetiresTransferDraftAndRejectsMismatchedSessionBeforeCreatingCopy() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "Remote")
        let session = UUID()
        try await fixture.disk.deferWrite(path: path, original: "Initial", text: "Local", session: session)

        var buffer = DraftBuffer(path: path, original: "Initial")
        buffer.text = "Local"
        await expectVaultError { _ = try await fixture.disk.keepBoth(buffer, session: UUID()) }
        let before = try await fixture.disk.snapshot()
        XCTAssertEqual(before.files.map(\.path), [path])

        let copy = try await fixture.disk.keepBoth(buffer, session: session)
        XCTAssertEqual(try fixture.bytes(path), Data("Remote".utf8))
        XCTAssertEqual(try fixture.bytes(copy.path), Data("Local".utf8))

        // Subsequent deferred edit on the new conflict copy must succeed without path mismatch.
        try await fixture.disk.deferWrite(path: copy.path, original: "Local", text: "Updated", session: session)
        let opening = try await reopen(fixture)
        XCTAssertEqual(opening.snapshot.files.map(\.path).sorted(), [path, copy.path].sorted())
        XCTAssertEqual(try fixture.bytes(copy.path), Data("Updated".utf8))
    }

    private func assertPreservedRecovery(
        _ change: VaultChange, expectedPaths: Set<String>, canUndo: Bool, canRedo: Bool
    ) {
        XCTAssertTrue(change.recoveredStorage)
        XCTAssertTrue(change.resumedAction)
        XCTAssertEqual(change.restoredNote, "Restored.md")
        XCTAssertEqual(change.moved, ["Old.md": "New.md"])
        XCTAssertEqual(change.deleted, ["Gone.md"])
        XCTAssertTrue(change.preferencesUpdated)
        XCTAssertEqual(change.canUndo, canUndo)
        XCTAssertEqual(change.canRedo, canRedo)
        XCTAssertEqual(change.changedPaths, expectedPaths)
        XCTAssertTrue(change.noteRemovalPaths.isEmpty)
        XCTAssertTrue(change.localFlags.isEmpty)
        XCTAssertTrue(change.submittedFlags.isEmpty)
        XCTAssertNil(change.singleRevision)
    }

    private func reopen(_ fixture: OperationFixture) async throws -> VaultOpening {
        let vault = Vault(id: "desk", label: "Desk", alias: nil, root: fixture.root, repositoryURL: nil)
        return try await VaultOpening.read(vault, home: fixture.home)
    }
}
