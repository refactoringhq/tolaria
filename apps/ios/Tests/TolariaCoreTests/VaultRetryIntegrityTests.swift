import XCTest
@testable import TolariaCore

final class VaultRetryIntegrityTests: XCTestCase {
    private enum Interruption: Error { case afterStep }

    func testImmediateUndoRetryDoesNotAlsoUndoPreviousRelationship() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let source = Note(path: "Source.md", source: "# Source\n", modified: .distantPast)
        try fixture.save(source.path, source.source)
        let first = try await create("First", from: source, in: fixture)
        let updated = Note(path: source.path, source: first.content, modified: .distantPast)
        let second = try await create("Second", from: updated, in: fixture)
        try await interrupt(fixture) { try await $0.undo() }
        XCTAssertEqual(try fixture.bytes(source.path), Data(first.content.utf8))
        XCTAssertTrue(fixture.exists(second.target.path))
        let retry = try await fixture.operations.undo()
        XCTAssertTrue(retry.canUndo)
        XCTAssertTrue(retry.canRedo)
        XCTAssertEqual(retry.deleted, [second.target.path])
        XCTAssertTrue(fixture.exists(first.target.path))
        XCTAssertFalse(fixture.exists(second.target.path))
        XCTAssertEqual(try fixture.bytes(source.path), Data(first.content.utf8))
        let last = try await fixture.operations.undo()
        XCTAssertFalse(last.canUndo)
        XCTAssertEqual(try fixture.bytes(source.path), Data(source.source.utf8))
    }

    func testImmediateRedoRetryLeavesTheFollowingRedoAvailable() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let path = "Entry.md"
        try fixture.save(path, "Initial")
        try await fixture.run(.revise(path: path, before: "Initial", after: "First"))
        try await fixture.run(.revise(path: path, before: "First", after: "Second"))
        try await fixture.operations.undo()
        try await fixture.operations.undo()
        try await interrupt(fixture) { try await $0.redo() }
        let retry = try await fixture.operations.redo()
        XCTAssertTrue(retry.canRedo)
        XCTAssertEqual(try fixture.bytes(path), Data("First".utf8))
        let last = try await fixture.operations.redo()
        XCTAssertFalse(last.canRedo)
        XCTAssertEqual(try fixture.bytes(path), Data("Second".utf8))
    }

    func testImmediateSubmitRetryReturnsRecoveredChangeWithoutRevalidatingOldSnapshot() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let path = "Entry.md"
        try fixture.save(path, "Initial")
        let before = try await fixture.disk.snapshot()
        let edit = VaultOperation.revise(path: path, before: "Initial", after: "Edited")
        try await interrupt(fixture) { try await $0.perform(edit, expecting: before) }
        let retry = try await fixture.operations.perform(edit, expecting: before)
        XCTAssertEqual(retry.changedPaths, [path])
        XCTAssertTrue(retry.canUndo)
        XCTAssertEqual(try fixture.bytes(path), Data("Edited".utf8))
        let undo = try await fixture.operations.undo()
        XCTAssertFalse(undo.canUndo)
        XCTAssertEqual(try fixture.bytes(path), Data("Initial".utf8))
    }

    private func create(_ title: String, from source: Note, in fixture: OperationFixture) async throws
    -> RelationshipCreation {
        let links = NeighborhoodLinks(library: Library(notes: [source]), workspaceAlias: "Lab")
        let editor = RelationshipEditor(source: source, links: links)
        let change = try editor.creating(title, for: "Has", now: .distantPast)
        try await fixture.run(.relationship(change))
        return change
    }

    private func interrupt(
        _ fixture: OperationFixture, action: (VaultOperations) async throws -> VaultChange
    ) async throws {
        let crashing = VaultOperations(root: fixture.root, home: fixture.home, alias: "Lab") { step in
            if step == 0 { throw Interruption.afterStep }
        }
        do {
            _ = try await action(crashing)
            XCTFail("Expected interruption after the first durable step")
        } catch Interruption.afterStep {}
    }
}
