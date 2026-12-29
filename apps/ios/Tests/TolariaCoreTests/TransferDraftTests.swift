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

    private func reopen(_ fixture: OperationFixture) async throws -> VaultOpening {
        let vault = Vault(id: "desk", label: "Desk", alias: nil, root: fixture.root, repositoryURL: nil)
        return try await VaultOpening.read(vault, home: fixture.home)
    }
}
