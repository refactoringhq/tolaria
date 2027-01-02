import XCTest
@testable import TolariaCore

final class ReplacementRecoveryBoundaryTests: XCTestCase {
    func testTemporarilyUnavailableParentRetainsOriginalForReversal() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let review = try prepare(vault)
        let interrupted = VaultOperations(root: vault.root, home: vault.home) { _ in
            throw CocoaError(.fileWriteUnknown)
        }
        do {
            _ = try await interrupted.replace(review, selected: ["Notes/A.md"])
            XCTFail("Did not interrupt after the exchange")
        } catch is InterruptedSubmission {}
        let visible = vault.root.appending(path: "Notes")
        let hidden = vault.root.appending(path: ".Notes")
        try FileManager.default.moveItem(at: visible, to: hidden)
        do {
            _ = try await vault.operations.recover()
            XCTFail("Lookup failure lost the private original")
        } catch {}
        XCTAssertThrowsError(try settled(vault))
        try FileManager.default.moveItem(at: hidden, to: visible)
        _ = try await vault.operations.recover()
        XCTAssertEqual(try vault.bytes("Notes/A.md"), Data("Before".utf8))
        try settled(vault)
    }

    func testWritingAnOldHandleDoesNotPublishABrokenUndo() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let review = try prepare(vault)
        let path = "Notes/A.md"
        let file = try FileHandle(forWritingTo: vault.root.appending(path: path))
        defer { try? file.close() }
        _ = try await vault.operations.replace(review, selected: [path])
        try file.write(contentsOf: Data("Updated elsewhere".utf8))
        try file.synchronize()
        do {
            try await vault.operations.undo()
            XCTFail("An unexpected edit became Undo input")
        } catch {}
        try settled(vault)
        XCTAssertEqual(try vault.bytes(path), Data("After".utf8))
    }

    func testUnexpectedHandleWriteSurvivesHistoryExpirationAndIsReadable() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let review = try prepare(vault)
        let path = "Notes/A.md"
        let file = try FileHandle(forWritingTo: vault.root.appending(path: path))
        defer { try? file.close() }
        _ = try await vault.operations.replace(review, selected: [path])
        let content = "\u{FEFF}Other editor\r\n"
        try file.write(contentsOf: Data(content.utf8))
        try file.synchronize()
        let first = try await vault.operations.recoveredReplacements()
        let held = try XCTUnwrap(first.first(where: \.displaced))
        XCTAssertEqual(held.path, path)
        for index in 1...100 { try await vault.run(.createFolder(path: "Folder-\(index)")) }
        let reopened = VaultOperations(root: vault.root, home: vault.home)
        let copies = try await reopened.recoveredReplacements()
        XCTAssertEqual(copies.count, 2)
        let other = try await reopened.readReplacement(held)
        XCTAssertEqual(Data(other.utf8), Data(content.utf8))
        let previous = try XCTUnwrap(copies.first { !$0.displaced })
        let original = try await reopened.readReplacement(previous)
        XCTAssertEqual(original, "Before")
        XCTAssertEqual(try vault.bytes(path), Data("After".utf8))
        try file.write(contentsOf: Data("Updated".utf8))
        do {
            _ = try await reopened.readReplacement(held)
            XCTFail("Accepted stale private bytes")
        } catch WorkspaceFileError.externalChange {}
    }

    func testRepeatAfterLargerIndependentBatchEvictsTheOldIdentityMapping() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let paths = (1...100).map { "Other-\($0).md" }
        for path in paths { try vault.save(path, "Unrelated") }
        let review = try prepare(vault)
        try vault.save("B.md", "Separate")
        try await vault.run(.bulk(paths: paths, action: .archive))
        _ = try await vault.operations.replace(review, selected: ["Notes/A.md"])
        try await vault.run(.bulk(paths: ["Notes/A.md", "B.md"], action: .archive))
        for _ in 1...3 { try await vault.operations.undo() }
        XCTAssertEqual(try vault.bytes("Notes/A.md"), Data("Before".utf8))
        try await vault.operations.redo()
        try await vault.operations.redo()
        XCTAssertEqual(try vault.bytes("Notes/A.md"), Data("After".utf8))
        try settled(vault)
        _ = try await vault.operations.recover()
    }

    func testReplacementKeepsPrivateFilePermissions() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let review = try prepare(vault)
        let path = "Notes/A.md"
        let file = vault.root.appending(path: path)
        let manager = FileManager.default
        try manager.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
        _ = try await vault.operations.replace(review, selected: [path])
        let edited = try manager.attributesOfItem(atPath: file.path)
        XCTAssertEqual(edited[.posixPermissions] as? Int, 0o600)
        try await vault.operations.undo()
        let reverted = try manager.attributesOfItem(atPath: file.path)
        XCTAssertEqual(reverted[.posixPermissions] as? Int, 0o600)
    }

    private func prepare(_ vault: OperationFixture) throws -> VaultReplacement {
        let note = Note(path: "Notes/A.md", source: "Before", modified: .distantPast)
        try vault.save(note.path, note.source)
        return try VaultReplacementQuery(find: "Before", replacement: "After").review([note], root: vault.root)
    }

    private func settled(_ vault: OperationFixture) throws {
        let directory = try VaultOperationHistory.location(root: vault.root, home: vault.home)
        try VaultOperationHistory.requireSettled(at: directory)
    }
}
