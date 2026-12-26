import XCTest
@testable import TolariaCore

final class RelationshipPersistenceTests: XCTestCase {
    private let source = Note(path: "Source.md", source: "\u{FEFF}# Source\r\nOriginal.\r\n", modified: .distantPast)

    func testPlanContainsExactBeforeAndAfterAndOneStagedCreation() throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(source.path, source.source)
        let catalog = try inventory(fixture, text: source.source)
        let creation = try make()
        let plan = try VaultOperationPlan(action: .relationship(creation), catalog: catalog, record: fixture.home)
        let stored = try JSONEncoder().encode(plan)
        let saved = try JSONDecoder().decode(VaultOperationPlan.self, from: stored)
        XCTAssertEqual(saved.edits.count, 1)
        XCTAssertEqual(saved.edits.first?.before, Data(source.source.utf8))
        XCTAssertEqual(saved.edits.first?.after, Data(creation.content.utf8))
        XCTAssertEqual(saved.transfers.count, 1)
        XCTAssertEqual(saved.created, [creation.target.path])
        XCTAssertFalse(fixture.exists(creation.target.path))
        XCTAssertEqual(try fixture.bytes(source.path), Data(source.source.utf8))
    }

    func testExternalChangesAndLateCollisionsLeaveOriginalBytesUntouched() throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let creation = try make()
        let text = source.source + "External"
        try fixture.save(source.path, text)
        let stale = try inventory(fixture, text: text)
        let action = VaultOperation.relationship(creation)
        XCTAssertThrowsError(try VaultOperationPlan(action: action, catalog: stale, record: fixture.home))
        XCTAssertEqual(try fixture.bytes(source.path), Data(text.utf8))
        XCTAssertFalse(fixture.exists(creation.target.path))
        try fixture.save(source.path, source.source)
        let original = try inventory(fixture, text: source.source)
        try fixture.save(creation.target.path, "Unexpected")
        XCTAssertThrowsError(try VaultOperationPlan(action: action, catalog: original, record: fixture.home))
        XCTAssertEqual(try fixture.bytes(creation.target.path), Data("Unexpected".utf8))
        XCTAssertEqual(try fixture.bytes(source.path), Data(source.source.utf8))
    }

    func testUndoAndRedoAcrossRelaunchTreatBothFilesAsOneEdit() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(source.path, source.source)
        let creation = try make()
        let result = try await fixture.run(.relationship(creation))
        XCTAssertEqual(result.changedPaths, [source.path, creation.target.path])
        XCTAssertEqual(try fixture.bytes(source.path), Data(creation.content.utf8))
        let next = VaultOperations(root: fixture.root, home: fixture.home)
        let undo = try await next.undo()
        XCTAssertTrue(undo.canRedo)
        XCTAssertFalse(fixture.exists(creation.target.path))
        XCTAssertEqual(try fixture.bytes(source.path), Data(source.source.utf8))
        _ = try await next.redo()
        XCTAssertEqual(try fixture.bytes(source.path), Data(creation.content.utf8))
        XCTAssertEqual(try fixture.bytes(creation.target.path), Data(creation.target.source.utf8))
    }

    private func inventory(_ fixture: OperationFixture, text: String) throws -> VaultOperationCatalog {
        let file = VaultFile(path: source.path, source: text, modified: source.modified)
        return try VaultOperationCatalog(VaultSnapshot(files: [file], folders: []), root: fixture.root, alias: nil)
    }

    private func make() throws -> RelationshipCreation {
        let links = NeighborhoodLinks(library: Library(notes: [source]), workspaceAlias: nil)
        return try RelationshipEditor(source: source, links: links).creating("Target", for: "Has", now: .distantPast)
    }
}
