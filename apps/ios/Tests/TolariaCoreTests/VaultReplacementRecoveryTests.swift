import XCTest
@testable import TolariaCore

final class VaultReplacementRecoveryTests: XCTestCase {
    func testInterruptionThenCompetingSecondWriterRestoresFirstAndKeepsPreviousUndo() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try await vault.run(.createFolder(path: "Earlier"))
        let review = try prepare(vault)
        let prior = try XCTUnwrap(LocalVersionIdentity(vault.root.appending(path: "A.md")))
        try await interrupt(vault, review: review)
        XCTAssertEqual(try vault.bytes("B.md"), Data("Old B".utf8))
        try vault.save("Other writer", atPath: "B.md")
        let reopened = VaultOperations(root: vault.root, home: vault.home)
        let result = try await reopened.recover()
        XCTAssertTrue(result.canUndo)
        XCTAssertNil(result.completedSubmission)
        XCTAssertEqual(try vault.bytes("A.md"), Data("Old A".utf8))
        XCTAssertTrue(prior.matchesTransfer(at: vault.root.appending(path: "A.md")))
        XCTAssertEqual(try vault.bytes("B.md"), Data("Other writer".utf8))
        try settled(vault)
        try await reopened.undo()
        XCTAssertFalse(vault.exists("Earlier"))
        XCTAssertEqual(try vault.bytes("B.md"), Data("Other writer".utf8))
        try settled(vault)
    }

    func testCrashDuringReversalThenOriginalContentReappearsCannotRestartForwardWrites() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let review = try prepare(vault)
        try await interrupt(vault, review: review)
        try vault.save("Different", atPath: "B.md")
        do {
            _ = try await stopping(vault).recover()
            XCTFail("Did not stop during reversal")
        } catch CocoaError.fileWriteUnknown {}
        try vault.save("Old B", atPath: "B.md")
        let result = try await vault.operations.recover()
        XCTAssertFalse(result.canUndo)
        XCTAssertNil(result.completedSubmission)
        XCTAssertEqual(try vault.bytes("A.md"), Data("Old A".utf8))
        XCTAssertEqual(try vault.bytes("B.md"), Data("Old B".utf8))
        try settled(vault)
    }

    func testSameBytesFromAnotherWriterAreNeverRolledBack() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let review = try prepare(vault)
        try await interrupt(vault, review: review)
        try vault.save("New A", atPath: "A.md")
        try vault.save("Other writer", atPath: "B.md")
        let replacement = try XCTUnwrap(LocalVersionIdentity(vault.root.appending(path: "A.md")))
        let result = try await vault.operations.recover()
        XCTAssertFalse(result.canUndo)
        XCTAssertEqual(LocalVersionIdentity(vault.root.appending(path: "A.md")), replacement)
        XCTAssertEqual(try vault.bytes("B.md"), Data("Other writer".utf8))
        try settled(vault)
    }

    func testRetryAfterFirstExchangeCompletesOnceAndCanBeUndoneAndRedone() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let review = try prepare(vault)
        try await interrupt(vault, review: review)
        let result = try await vault.operations.replace(review, selected: ["A.md", "B.md"])
        XCTAssertEqual(result.completedSubmission, review.id)
        XCTAssertTrue(result.resumedAction)
        XCTAssertEqual(try vault.bytes("B.md"), Data("New B".utf8))
        let undone = try await vault.operations.undo()
        XCTAssertFalse(undone.canUndo)
        XCTAssertEqual(try vault.bytes("A.md"), Data("Old A".utf8))
        XCTAssertEqual(try vault.bytes("B.md"), Data("Old B".utf8))
        try await vault.operations.redo()
        XCTAssertEqual(try vault.bytes("A.md"), Data("New A".utf8))
        try settled(vault)
    }

    func testInterruptedUndoRollsBackItsPrefixWhenAnotherNoteHasChanged() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let review = try prepare(vault)
        _ = try await vault.operations.replace(review, selected: ["A.md", "B.md"])
        do {
            try await stopping(vault).undo()
            XCTFail("Did not stop during Undo")
        } catch CocoaError.fileWriteUnknown {}
        XCTAssertEqual(try vault.bytes("A.md"), Data("Old A".utf8))
        XCTAssertEqual(try vault.bytes("B.md"), Data("New B".utf8))
        try vault.save("External B", atPath: "B.md")
        let result = try await vault.operations.recover()
        XCTAssertTrue(result.canUndo)
        XCTAssertFalse(result.canRedo)
        XCTAssertEqual(try vault.bytes("A.md"), Data("New A".utf8))
        XCTAssertEqual(try vault.bytes("B.md"), Data("External B".utf8))
        try settled(vault)
    }

    func testUndoOfLaterEditPreservesReplacementUndoAndRedo() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let review = try prepare(vault)
        _ = try await vault.operations.replace(review, selected: ["A.md", "B.md"])
        try await vault.run(.revise(path: "A.md", before: "New A", after: "Edited"))
        try await vault.operations.undo()
        XCTAssertEqual(try vault.bytes("A.md"), Data("New A".utf8))
        try await vault.operations.undo()
        XCTAssertEqual(try vault.bytes("A.md"), Data("Old A".utf8))
        try await vault.operations.redo()
        try await vault.operations.redo()
        XCTAssertEqual(try vault.bytes("A.md"), Data("Edited".utf8))
    }

    func testRecreatedPrivateOperationDirectoryCannotRedirectRecovery() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let review = try prepare(vault)
        try await interrupt(vault, review: review)
        let history = try VaultOperationHistory.location(root: vault.root, home: vault.home)
        let record = history.appending(path: review.id.uuidString)
        let original = history.appending(path: "Original")
        let manager = FileManager.default
        try manager.moveItem(at: record, to: original)
        try manager.copyItem(at: original, to: record)
        do {
            _ = try await vault.operations.recover()
            XCTFail("Accepted an untrusted replacement directory")
        } catch WorkspaceFileError.externalChange {}
        XCTAssertEqual(try vault.bytes("A.md"), Data("New A".utf8))
        XCTAssertEqual(try vault.bytes("B.md"), Data("Old B".utf8))
        try manager.removeItem(at: record)
        try manager.moveItem(at: original, to: record)
        _ = try await vault.operations.recover()
        XCTAssertEqual(try vault.bytes("A.md"), Data("Old A".utf8))
        XCTAssertEqual(try vault.bytes("B.md"), Data("Old B".utf8))
        try settled(vault)
    }

    func testRejectsSharedFileBeforePublishingAnyIntent() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let review = try prepare(vault)
        let alias = vault.home.appending(path: "Other.md")
        try FileManager.default.linkItem(at: vault.root.appending(path: "B.md"), to: alias)
        do {
            _ = try await vault.operations.replace(review, selected: ["A.md", "B.md"])
            XCTFail("Shared file cannot be moved into private history")
        } catch WorkspaceFileError.externalChange {}
        XCTAssertEqual(try vault.bytes("A.md"), Data("Old A".utf8))
        XCTAssertEqual(try vault.bytes("B.md"), Data("Old B".utf8))
        XCTAssertEqual(try Data(contentsOf: alias), Data("Old B".utf8))
        try settled(vault)
    }

    private func prepare(_ vault: OperationFixture) throws -> VaultReplacement {
        let notes = try ["A", "B"].map { name in
            try vault.save(name + ".md", "Old " + name)
            return Note(path: name + ".md", source: "Old " + name, modified: .distantPast)
        }
        return try VaultReplacementQuery(find: "Old", replacement: "New").review(notes, root: vault.root)
    }

    private func stopping(_ vault: OperationFixture) -> VaultOperations {
        VaultOperations(root: vault.root, home: vault.home) { _ in throw CocoaError(.fileWriteUnknown) }
    }

    private func interrupt(_ vault: OperationFixture, review: VaultReplacement) async throws {
        do {
            _ = try await stopping(vault).replace(review, selected: ["A.md", "B.md"])
            XCTFail("Did not interrupt after first exchange")
        } catch let pending as InterruptedSubmission {
            XCTAssertEqual(pending.record, review.id)
        }
        XCTAssertEqual(try vault.bytes("A.md"), Data("New A".utf8))
    }

    private func settled(_ vault: OperationFixture) throws {
        let directory = try VaultOperationHistory.location(root: vault.root, home: vault.home)
        try VaultOperationHistory.requireSettled(at: directory)
        let text = try managedWorkspaceText(vault.root.absoluteString, home: vault.home)
        XCTAssertFalse(FileManager.default.fileExists(atPath: text.journal.path))
    }
}

private extension OperationFixture {
    func save(_ source: String, atPath path: String) throws {
        try Data(source.utf8).write(to: root.appending(path: path), options: .atomic)
    }
}
