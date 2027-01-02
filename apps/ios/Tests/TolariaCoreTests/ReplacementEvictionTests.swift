import XCTest
@testable import TolariaCore

final class ReplacementEvictionTests: XCTestCase {
    func testRenameAndInterveningBatchKeepVerifiedUndoAfterReopen() async throws {
        try await exercise(.rename)
    }

    func testTwoOverlappingBatchesKeepVerifiedUndoAfterReopen() async throws {
        try await exercise(.organize)
    }

    func testAtomicSubstituteCannotInheritTheMovedSlotAfterEviction() async throws {
        try await exercise(.rename, substitute: true)
    }

    func testAtomicSubstituteCannotInheritTheIntermediateSlotAfterEviction() async throws {
        try await exercise(.organize, substitute: true)
    }

    func testReplacedFileAtTheRenamedPathDoesNotFollowTheOriginalBinding() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try await prepare(vault, .rename)
        try await vault.operations.undo()
        try await vault.operations.undo()
        let url = vault.root.appending(path: "C.md")
        try Data("After".utf8).write(to: url, options: .atomic)
        let outside = try XCTUnwrap(LocalVersionIdentity(url))
        try await vault.operations.undo()
        do {
            try await vault.operations.undo()
            XCTFail("Moving the outside file must not authorize it")
        } catch WorkspaceFileError.externalChange {}
        XCTAssertEqual(LocalVersionIdentity(vault.root.appending(path: "A.md")), outside)
        XCTAssertEqual(try vault.bytes("A.md"), Data("After".utf8))
    }

    func testBranchingAfterEvictionPreservesTheIntermediateBatchesOwnProof() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try await prepare(vault, .organize)
        try await vault.operations.undo()
        try await vault.operations.undo()
        try await vault.run(.createFolder(path: "Branch"))
        let reopened = VaultOperations(root: vault.root, home: vault.home)
        for _ in 1...3 { try await reopened.undo() }
        XCTAssertEqual(try vault.bytes("A.md"), Data("Before".utf8))
    }

    private enum Change {
        case rename, organize
        var path: String { self == .rename ? "C.md" : "A.md" }
    }

    private func exercise(_ change: Change, substitute: Bool = false) async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try await prepare(vault, change)
        try await unwind(vault)
        if substitute {
            try await rejectSubstitution(in: vault)
            return
        }
        try await vault.operations.undo()
        XCTAssertEqual(try vault.bytes("A.md"), Data("Before".utf8))
        for _ in 1...4 { try await vault.operations.redo() }
        try await unwind(vault)
        try await vault.operations.undo()
        XCTAssertEqual(try vault.bytes("A.md"), Data("Before".utf8))
    }

    private func unwind(_ vault: OperationFixture) async throws {
        let opened = VaultOperations(root: vault.root, home: vault.home)
        try await opened.undo()
        try await opened.undo()
        let reopened = VaultOperations(root: vault.root, home: vault.home)
        try await reopened.undo()
        XCTAssertEqual(try vault.bytes("A.md"), Data("After".utf8))
        XCTAssertEqual(try vault.bytes("B.md"), Data("Separate".utf8))
        XCTAssertFalse(vault.exists("C.md"))
    }

    private func prepare(_ vault: OperationFixture, _ change: Change) async throws {
        let others = (1...100).map { "Other-\($0).md" }
        for path in others { try vault.save(path, "Separate") }
        try vault.save("B.md", "Separate")
        let note = Note(path: "A.md", source: "Before", modified: .distantPast)
        try vault.save(note.path, note.source)
        let query = VaultReplacementQuery(find: "Before", replacement: "After")
        let review = try query.review([note], root: vault.root)
        _ = try await vault.operations.replace(review, selected: [note.path])
        switch change {
        case .rename: try await vault.run(.move(from: note.path, to: change.path))
        case .organize: try await vault.run(.bulk(paths: [note.path, "B.md"], action: .organize))
        }
        try await vault.run(.bulk(paths: others, action: .archive))
        try await vault.run(.bulk(paths: [change.path, "B.md"], action: .archive))
    }

    private func rejectSubstitution(in vault: OperationFixture) async throws {
        let url = vault.root.appending(path: "A.md")
        let original = try XCTUnwrap(LocalVersionIdentity(url))
        try Data("After".utf8).write(to: url, options: .atomic)
        let replacement = try XCTUnwrap(LocalVersionIdentity(url))
        XCTAssertNotEqual(original.number, replacement.number)
        do {
            try await vault.operations.undo()
            XCTFail("An outside replacement must not inherit the slot")
        } catch WorkspaceFileError.externalChange {}
        XCTAssertEqual(LocalVersionIdentity(url), replacement)
        XCTAssertEqual(try vault.bytes("A.md"), Data("After".utf8))
    }
}
