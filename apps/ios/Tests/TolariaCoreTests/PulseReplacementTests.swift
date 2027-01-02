import XCTest
@testable import TolariaCore

final class PulseReplacementTests: XCTestCase {
    func testRestoringACommittedRevisionIsAnUndoableLocalEditWithExactBytes() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let source = "\u{FEFF}---\r\nstatus: pending\r\n---\r\n# Cafe\u{301}\r\n\r\n🌊\r\n"
        let snapshot = try review(vault, source: source)
        let change = try await vault.operations.restorePulse(snapshot)
        try await vault.operations.verifyPulse(snapshot)
        XCTAssertEqual(change.completedSubmission, snapshot.replacement.id)
        XCTAssertEqual(change.changedPaths, ["Note.md"])
        XCTAssertEqual(try vault.bytes("Note.md"), Data(source.utf8))
        let reopened = VaultOperations(root: vault.root, home: vault.home)
        try await reopened.undo()
        XCTAssertEqual(try vault.bytes("Note.md"), Data("Local draft\n".utf8))
        try await refused { try await reopened.verifyPulse(snapshot) }
        try await reopened.redo()
        XCTAssertEqual(try vault.bytes("Note.md"), Data(source.utf8))
    }

    func testSameBytesNewFileAndPrivatePathsAreRefused() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let snapshot = try review(vault)
        let file = vault.root.appending(path: "Note.md")
        try Data("Local draft\n".utf8).write(to: file, options: .atomic)
        try await refused { _ = try await vault.operations.restorePulse(snapshot) }
        let fresh = try review(vault)
        _ = try await vault.operations.retainPrivateFiles(["Note.md"])
        try await refused { _ = try await vault.operations.restorePulse(fresh) }
        XCTAssertEqual(try vault.bytes("Note.md"), Data("Local draft\n".utf8))
    }

    func testInterruptedRestoreRecoversOnceAndDetectsReplacedReceipt() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let snapshot = try review(vault)
        let interrupted = VaultOperations(root: vault.root, home: vault.home) { _ in
            throw CocoaError(.fileWriteUnknown)
        }
        let result = try await interrupted.restorePulse(snapshot)
        XCTAssertEqual(result.completedSubmission, snapshot.replacement.id)
        try await vault.operations.verifyPulse(snapshot)
        let file = vault.root.appending(path: "Note.md")
        try Data("Committed".utf8).write(to: file, options: .atomic)
        try await refused { try await vault.operations.verifyPulse(snapshot) }
        XCTAssertEqual(try vault.bytes("Note.md"), Data("Committed".utf8))
    }

    func testUnchangedInvalidOrOutOfBudgetDestinationsAreRejected() throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        for content in ["Local draft\n", "---\nsecret: value", "Hello\0World", String(repeating: "x", count: 32_001)] {
            XCTAssertThrowsError(try review(vault, source: content))
        }
        XCTAssertFalse(PulseReplacement.allows(source: "Hello\0World", path: "Note.md"))
        XCTAssertFalse(PulseReplacement.allows(source: "version https://git-lfs.github.com/spec/v1\n", path: "Note.md"))
        let current = Note(path: "Note.md", source: "Local draft\n", modified: .distantPast)
        XCTAssertThrowsError(try PulseReplacement(current: current, path: "note.md", source: "Old", root: vault.root))
        XCTAssertEqual(try vault.bytes("Note.md"), Data("Local draft\n".utf8))
    }

    func testCheckoutChangedWhileWaitingForTheWriterCannotPublishOrConsumeHistory() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try await vault.run(.createFolder(path: "Today"))
        let folder = try VaultOperationHistory.location(root: vault.root, home: vault.home)
        let index = folder.appending(path: "history.json")
        let before = try Data(contentsOf: index)
        let snapshot = try review(vault)
        let record = folder.appending(path: snapshot.replacement.id.uuidString)
        try await refused {
            _ = try await vault.operations.restorePulse(snapshot) {
                XCTAssertTrue(FileManager.default.fileExists(atPath: record.path))
                throw WorkspaceFileError.externalChange
            }
        }
        XCTAssertEqual(try Data(contentsOf: index), before)
        XCTAssertFalse(FileManager.default.fileExists(atPath: record.path))
        XCTAssertEqual(try vault.bytes("Note.md"), Data("Local draft\n".utf8))
        let copies = try await vault.operations.recoveredReplacements()
        XCTAssertTrue(copies.isEmpty)
    }

    private func review(_ vault: OperationFixture, source: String = "Committed") throws -> PulseReplacement {
        let current = Note(path: "Note.md", source: "Local draft\n", modified: .distantPast)
        try vault.save(current.path, current.source)
        return try PulseReplacement(current: current, path: current.path, source: source, root: vault.root)
    }

    private func refused(_ action: () async throws -> Void) async throws {
        do {
            try await action()
            XCTFail("Accepted stale restore")
        } catch { XCTAssertTrue(error is WorkspaceFileError) }
    }
}
