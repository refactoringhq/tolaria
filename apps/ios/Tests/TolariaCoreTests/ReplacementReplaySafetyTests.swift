import XCTest
@testable import TolariaCore

final class ReplacementReplaySafetyTests: XCTestCase {
    private let path = "Notes/B.md"

    func testDescriptorPathOnlyExpandsTheSystemVarAlias() {
        let path = "/var/mobile/Containers/Fixture/AnotherLink/slot"
        let file = URL(fileURLWithPath: path, isDirectory: false)
        #if canImport(Darwin)
        let link = try? FileManager.default.destinationOfSymbolicLink(atPath: "/var")
        let hasAlias = link == "private/var" || link == "/private/var"
        XCTAssertEqual(replacementDescriptorPath(file), hasAlias ? "/private" + path : path)
        #else
        XCTAssertEqual(replacementDescriptorPath(file), path)
        #endif
        for other in ["/tmp/link/slot", "/private/var/link/slot", "/various/link/slot"] {
            XCTAssertEqual(replacementDescriptorPath(URL(fileURLWithPath: other)), other)
        }
    }

    func testMissingLeafSettlesRollbackAndKeepsOriginalAvailableAfterReopening() async throws {
        try await checkWithdrawal(renaming: false)
    }

    func testRenamedLeafSettlesRollbackWithoutTouchingTheMovedFile() async throws {
        try await checkWithdrawal(renaming: true)
    }

    private func checkWithdrawal(renaming: Bool) async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try await vault.run(.createFolder(path: "Earlier"))
        let review = try prepare(vault)
        let interrupted = VaultOperations(root: vault.root, home: vault.home) { step in
            if step == 1 { throw CocoaError(.fileWriteUnknown) }
        }
        do {
            _ = try await interrupted.replace(review, selected: ["Notes/A.md", path])
            XCTFail("Did not interrupt after both exchanges")
        } catch is InterruptedSubmission {}
        XCTAssertEqual(try vault.bytes(path), Data("New B".utf8))
        let file = vault.root.appending(path: path)
        if renaming {
            try FileManager.default.moveItem(at: file, to: vault.root.appending(path: "Moved.md"))
        } else {
            try FileManager.default.removeItem(at: file)
        }
        _ = try await vault.operations.recover()
        let reopened = VaultOperations(root: vault.root, home: vault.home)
        let result = try await reopened.recover()
        XCTAssertTrue(result.canUndo)
        XCTAssertFalse(vault.exists(path))
        XCTAssertEqual(try vault.bytes("Notes/A.md"), Data("Old A".utf8))
        if renaming { XCTAssertEqual(try vault.bytes("Moved.md"), Data("New B".utf8)) }
        let copies = try await reopened.recoveredReplacements()
        let original = try XCTUnwrap(copies.first { $0.path == path && !$0.displaced })
        let source = try await reopened.readReplacement(original)
        XCTAssertEqual(source, "Old B")
        try await reopened.undo()
        XCTAssertFalse(vault.exists("Earlier"))
    }

    func testRepeatedEditsBeforeAndAfterReplacementKeepBothDirectionsReachable() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try vault.save(path, "Earlier")
        try await vault.run(.revise(path: path, before: "Earlier", after: "Old B"))
        let review = try prepare(vault, existing: true)
        _ = try await vault.operations.replace(review, selected: [path])
        try await vault.run(.revise(path: path, before: "New B", after: "Later"))
        for _ in 1...3 {
            let reopened = VaultOperations(root: vault.root, home: vault.home)
            for source in ["New B", "Old B", "Earlier"] {
                try await reopened.undo()
                XCTAssertEqual(try vault.bytes(path), Data(source.utf8))
            }
            for source in ["Old B", "New B", "Later"] {
                try await reopened.redo()
                XCTAssertEqual(try vault.bytes(path), Data(source.utf8))
            }
        }
    }

    func testRestrictedFileCannotBecomePublicThroughUndo() async throws {
        try await checkRestriction(undo: true)
    }

    func testRestrictedFileCannotBecomePublicThroughRedo() async throws {
        try await checkRestriction(undo: false)
    }

    private func checkRestriction(undo: Bool) async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let review = try prepare(vault)
        let file = vault.root.appending(path: path)
        let manager = FileManager.default
        try manager.setAttributes([.posixPermissions: 0o644], ofItemAtPath: file.path)
        _ = try await vault.operations.replace(review, selected: [path])
        if !undo { try await vault.operations.undo() }
        let before = try XCTUnwrap(LocalVersionIdentity(file))
        try manager.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
        do {
            if undo { try await vault.operations.undo() } else { try await vault.operations.redo() }
            XCTFail("Exchanged a note whose permissions had changed")
        } catch WorkspaceFileError.externalChange {}
        _ = try await vault.operations.recover()
        XCTAssertTrue(before.matchesTransfer(at: file))
        XCTAssertEqual(try vault.bytes(path), Data((undo ? "New B" : "Old B").utf8))
        let final = try manager.attributesOfItem(atPath: file.path)
        XCTAssertEqual(final[.posixPermissions] as? Int, 0o600)
    }

    private func prepare(_ vault: OperationFixture, existing: Bool = false) throws -> VaultReplacement {
        let notes = try ["A", "B"].map { name in
            let note = Note(path: "Notes/\(name).md", source: "Old " + name, modified: .distantPast)
            if !existing || note.path != path { try vault.save(note.path, note.source) }
            return note
        }
        return try VaultReplacementQuery(find: "Old", replacement: "New").review(notes, root: vault.root)
    }
}
