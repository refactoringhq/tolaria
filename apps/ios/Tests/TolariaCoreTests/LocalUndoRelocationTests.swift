import XCTest
@testable import TolariaCore

final class LocalUndoRelocationTests: XCTestCase {
    private let source = "\u{FEFF}# A\r\n[Reference](B.md)\r\n"
    private let moved = "\u{FEFF}# A\r\n[Reference](../B.md)\r\n"
    private var action: VaultOperation { .moveNotes(paths: ["A.md", "Other.md"], folder: "Work") }

    func testUndoAndRedoTrackTheRestoredNoteAcrossItsRelativeLinkRewrite() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try await populate(fixture)
        try await fixture.run(action)
        try await undoMoveAndRestore(in: fixture)
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        try await reopened.redo()
        try await reopened.redo()
        try await undoMoveAndRestore(in: fixture)
    }

    func testEditingAfterAPlainMovePreservesUndoAndRedoOfTheEarlierRestore() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "Restored")
        try fixture.save("Other.md", "Other")
        try fixture.save("Work/Keep.md", "Keep")
        try await restore("A.md", in: fixture)
        try await fixture.run(action)
        try await fixture.disk.save(DraftWrite(path: "Work/A.md", content: "Edited", expected: "Restored"))
        try await fixture.operations.undo()
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes("A.md"), Data("Restored".utf8))
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        try await reopened.undo()
        XCTAssertFalse(fixture.exists("A.md"))
        try await reopened.redo()
        try await reopened.redo()
        try await reopened.redo()
        XCTAssertEqual(try fixture.bytes("Work/A.md"), Data("Edited".utf8))
    }

    func testRelocationRefusesToCarryProofForAnUnrelatedDestination() throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "Prior")
        let file = fixture.root.appending(path: "A.md")
        let capture = LocalVersionCapture(root: fixture.root, path: "A.md")
        let after = try XCTUnwrap(capture.observe(file))
        try Data("Current".utf8).write(to: file, options: .atomic)
        after()
        let proof = try XCTUnwrap(capture.proof(record: UUID()))
        var continuity = LocalUndoContinuity()
        continuity.record(proof, path: "A.md", target: proof.before)
        var plan = VaultOperationPlan()
        plan.moved = ["A.md": "Work/A.md"]
        try fixture.save("Work/A.md", "Current")
        continuity.relocate(plan, undo: false, root: fixture.root)
        XCTAssertEqual(continuity.current(proof.before, at: "A.md"), proof.after)
        XCTAssertEqual(continuity.current(proof.before, at: "Work/A.md"), proof.before)
    }

    func testAnUnmovedBacklinkAlsoKeepsItsEarlierUndoIdentity() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try await populate(fixture)
        try fixture.save("Index.md", "[A](A.md)")
        try await restore("Index.md", in: fixture)
        try await fixture.run(action)
        XCTAssertEqual(try fixture.bytes("Index.md"), Data("[A](Work/A.md)".utf8))
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes("Index.md"), Data("[A](A.md)".utf8))
        try await fixture.operations.undo()
        XCTAssertFalse(fixture.exists("Index.md"))
        XCTAssertEqual(try fixture.bytes("A.md"), Data(source.utf8))
    }

    func testSameBytesAtTheRestoredPathDoNotAuthorizeUndoAfterAMove() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try await populate(fixture)
        try await fixture.run(action)
        try await fixture.operations.undo()
        let file = fixture.root.appending(path: "A.md")
        try Data(source.utf8).write(to: file, options: .atomic)
        let replacement = try XCTUnwrap(LocalVersionIdentity(file))
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        await expectVaultError { try await reopened.undo() }
        XCTAssertEqual(LocalVersionIdentity(file), replacement)
        XCTAssertEqual(try fixture.bytes("A.md"), Data(source.utf8))
    }

    private func populate(_ fixture: OperationFixture) async throws {
        try fixture.save("A.md", source)
        try fixture.save("B.md", "Reference")
        try fixture.save("Other.md", "Other")
        try fixture.save("Work/Keep.md", "Keep")
        try await restore("A.md", in: fixture)
    }

    private func restore(_ path: String, in fixture: OperationFixture) async throws {
        try await fixture.run(.delete(path: path))
        let items = try await fixture.operations.trashItems()
        let item = try XCTUnwrap(items.first { $0.path == path })
        try await fixture.operations.restoreTrash(item, to: path)
    }

    private func undoMoveAndRestore(in fixture: OperationFixture) async throws {
        XCTAssertEqual(try fixture.bytes("Work/A.md"), Data(moved.utf8))
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes("A.md"), Data(source.utf8))
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        try await reopened.undo()
        XCTAssertFalse(fixture.exists("A.md"))
        let items = try await reopened.trashItems()
        XCTAssertEqual(items.map(\.path), ["A.md"])
    }
}
