import XCTest
@testable import TolariaCore

final class LocalVersionSnapshotTests: XCTestCase {
    private let path = "Notes/Plan.md"
    private let before = "\u{FEFF}---\r\ncustom: one\r\n---\r\n# Plan\r\nRestored 👩‍💻\r\n"
    private let now = "---\ncustom: two\n---\n# Plan\nCurrent e\u{301}\n"

    func testRestoresExactMarkdownAndKeepsDisplacedTextForAnotherRestoreOrUndo() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let snapshot = try await sample(vault)
        let version = try XCTUnwrap(snapshot.history.versions.first)
        let id = UUID()
        let result = try await vault.operations.restoreVersion(version, from: snapshot, id: id)
        XCTAssertEqual(result.completedSubmission, id)
        XCTAssertEqual(result.changedPaths, [path])
        XCTAssertTrue(result.canUndo)
        XCTAssertEqual(try vault.bytes(path), Data(before.utf8))
        try await vault.operations.verifyRestoredVersion(version, from: snapshot, id: id)
        let reopened = VaultOperations(root: vault.root, home: vault.home)
        let history = try await reopened.localVersions(for: note(before))
        XCTAssertEqual(history.versions.map { Data($0.source.utf8) }, [Data(now.utf8), Data(before.utf8)])
        try await reopened.undo()
        XCTAssertEqual(try vault.bytes(path), Data(now.utf8))
        try await reopened.redo()
        XCTAssertEqual(try vault.bytes(path), Data(before.utf8))
    }

    func testIdenticalReplacementCannotBeRestoredOverOrAcceptedOnReadback() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let snapshot = try await sample(vault)
        let version = try XCTUnwrap(snapshot.history.versions.first)
        let id = UUID()
        _ = try await vault.operations.restoreVersion(version, from: snapshot, id: id)
        try Data(before.utf8).write(to: vault.root.appending(path: path), options: .atomic)
        do {
            try await vault.operations.verifyRestoredVersion(version, from: snapshot, id: id)
            XCTFail("Accepted an unverified replacement as our restored file")
        } catch WorkspaceFileError.externalChange {}
        try Data(now.utf8).write(to: vault.root.appending(path: path), options: .atomic)
        await refuse(vault, version, snapshot)
        XCTAssertEqual(try vault.bytes(path), Data(now.utf8))
    }

    func testCaseChangedFolderAndReusedRootCannotAdoptPreview() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let snapshot = try await sample(vault)
        let prior = try XCTUnwrap(snapshot.history.versions.first)
        let folder = vault.root.appending(path: "Notes")
        let renamed = vault.root.appending(path: "NOTES")
        let manager = FileManager.default
        let staging = vault.root.appending(path: "Staging")
        try manager.moveItem(at: folder, to: staging)
        try manager.moveItem(at: staging, to: renamed)
        await refuse(vault, prior, snapshot)
        try manager.moveItem(at: renamed, to: staging)
        try manager.moveItem(at: staging, to: folder)
        let old = vault.home.appending(path: "Original")
        try manager.moveItem(at: vault.root, to: old)
        try manager.createDirectory(at: vault.root, withIntermediateDirectories: false)
        try manager.moveItem(at: old.appending(path: "Notes"), to: folder)
        await refuse(vault, prior, snapshot)
        XCTAssertEqual(try vault.bytes(path), Data(now.utf8))
    }

    func testEditedPreviewOrRetiredProofNeverSuppliesSource() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let snapshot = try await sample(vault)
        let prior = try XCTUnwrap(snapshot.history.versions.first)
        await refuse(vault, LocalNoteVersion(id: prior.id, source: "Forged"), snapshot)
        let index = try VaultOperationHistory.location(root: vault.root, home: vault.home)
        try FileManager.default.removeItem(at: LocalVersionProof.file(prior.id, in: index))
        await refuse(vault, prior, snapshot)
        XCTAssertEqual(try vault.bytes(path), Data(now.utf8))
    }

    func testInterruptedRestoreReopensWithOneReversibleReceipt() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let snapshot = try await sample(vault)
        let prior = try XCTUnwrap(snapshot.history.versions.first)
        let interrupted = VaultOperations(root: vault.root, home: vault.home) { _ in
            throw CocoaError(.fileWriteUnknown)
        }
        let id = UUID()
        do {
            _ = try await interrupted.restoreVersion(prior, from: snapshot, id: id)
            XCTFail("Expected interruption after replacement")
        } catch let pending as InterruptedSubmission {
            XCTAssertEqual(pending.record, id)
        }
        let resumed = try await vault.operations.recover()
        XCTAssertEqual(resumed.completedSubmission, id)
        try await vault.operations.verifyRestoredVersion(prior, from: snapshot, id: id)
        try await vault.operations.undo()
        XCTAssertEqual(try vault.bytes(path), Data(now.utf8))
        try await vault.operations.undo()
        XCTAssertEqual(try vault.bytes(path), Data(before.utf8))
    }

    private func sample(_ vault: OperationFixture) async throws -> LocalVersionSnapshot {
        try vault.save(path, before)
        try await vault.disk.save(DraftWrite(path: path, content: now, expected: before))
        return try await vault.operations.localVersionSnapshot(for: note(now))
    }

    private func note(_ text: String) -> Note {
        Note(path: path, source: text, modified: .distantPast)
    }

    private func refuse(
        _ vault: OperationFixture, _ version: LocalNoteVersion, _ snapshot: LocalVersionSnapshot
    ) async {
        do {
            _ = try await vault.operations.restoreVersion(version, from: snapshot, id: UUID())
            XCTFail("A superseded version was accepted")
        } catch {}
    }
}
