import XCTest
@testable import TolariaCore

final class EditPersistenceTests: XCTestCase {
    let path = "Work/Plans.md"
    let original = "---\r\ntype: [Book, Draft]\r\nRating: 4\r\ncolor: yellow # keep\r\n---\r\n# Café 🪴\r\n"

    func testOpeningMarkdownAndLiteralTextCreatesNoHistoryOrContentChanges() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, original)
        let literal = "\u{FEFF}" + original
        try fixture.save("example.txt", literal)
        let body = try await fixture.disk.readSelection(path)
        XCTAssertEqual(Data(body.utf8), Data(original.utf8))
        let asset = try XCTUnwrap(AssetReference("example.txt"))
        let copy = try PreparedFile(asset: asset, root: fixture.root)
        var draft = try XCTUnwrap(asset.draft(data: copy.textBytes()))
        XCTAssertEqual(Data(draft.text.utf8), Data(literal.utf8))
        XCTAssertNil(draft.prepare())
        let loaded = try await reopen(fixture)
        XCTAssertEqual(loaded[path]?.type, "Book")
        XCTAssertEqual(loaded[path]?.field("Rating"), "4")
        let state = try await fixture.operations.recover()
        XCTAssertFalse(state.canUndo)
        XCTAssertEqual(try fixture.bytes(path), Data(original.utf8))
        XCTAssertEqual(try fixture.bytes(asset.path), Data(literal.utf8))
    }

    func testPropertyRemovalReopensWithoutChangingSiblingBytesAndUndoIsExact() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, original)
        let source = Note(path: path, source: original, modified: .distantPast)
        let after = try source.setting("Rating", to: nil, kind: .number)
        let write = DraftWrite(path: path, content: after, expected: original)
        try await fixture.disk.save(write)
        let library = try await reopen(fixture)
        XCTAssertNil(library[path]?.property("Rating"))
        XCTAssertEqual(try fixture.bytes(path), Data(original.replacingOccurrences(of: "Rating: 4\r\n", with: "").utf8))
        try await VaultOperations(root: fixture.root, home: fixture.home).undo()
        XCTAssertEqual(try fixture.bytes(path), Data(original.utf8))
        try fixture.save(path, original + "Incoming")
        let stale = DraftWrite(path: path, content: after, expected: original)
        await expectVaultError { _ = try await fixture.disk.save(stale) }
        XCTAssertEqual(try fixture.bytes(path), Data((original + "Incoming").utf8))
    }

    func testTypeSwitchKeepsSecondaryTypesAndRejectsAnExternalChange() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let source = Note(path: path, source: original, modified: .distantPast)
        let change = try VaultOperation.updatePrimaryType(source, to: "Essay")
        try fixture.save(path, original + "Incoming")
        await expectVaultError { _ = try await fixture.run(change) }
        XCTAssertEqual(try fixture.bytes(path), Data((original + "Incoming").utf8))
        try fixture.save(path, original)
        try await fixture.run(change)
        let library = try await reopen(fixture)
        XCTAssertEqual(library[path]?.property("type")?.items, ["Essay", "Draft"])
        XCTAssertEqual(library[path]?.body, source.body)
    }

    func testExistingRelationshipSurvivesReopenAndRejectsDuplicateAndStaleRemoval() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let header = "Belongs to: ['[[Atlas|Guide]]', '']\r\n"
        try fixture.save(path, original.replacingOccurrences(of: "Rating: 4\r\n", with: header))
        try fixture.save("Atlas.md", "# Atlas")
        try fixture.save("Team/Team.md", "# Team")
        let library = try await reopen(fixture)
        let source = try XCTUnwrap(library[path])
        let target = try XCTUnwrap(library["Team/Team.md"])
        let picker = RelationshipEditor(source: source, links: NeighborhoodLinks(library: library, workspaceAlias: nil))
        let previous = try XCTUnwrap(picker.snapshot.group(for: "belongs_to"))
        let value = try picker.adding(target, for: "belongs_to")
        let content = try source.setting(previous.key, to: value, kind: .list)
        try await fixture.disk.save(DraftWrite(path: path, content: content, expected: source.source))
        let saved = try await reopen(fixture)
        let current = try XCTUnwrap(saved[path])
        let updated = RelationshipEditor(source: current, links: NeighborhoodLinks(library: saved, workspaceAlias: nil))
        let group = try XCTUnwrap(updated.snapshot.group(for: "belongs_to"))
        XCTAssertEqual(group.key, "Belongs to")
        XCTAssertEqual(group.values, ["[[Atlas|Guide]]", "", "[[Team/Team]]"])
        XCTAssertTrue(saved.neighborhood(for: target).references.flatMap(\.notes).contains { $0.path == path })
        XCTAssertThrowsError(try updated.adding(target, for: "belongs_to"))
        XCTAssertThrowsError(try VaultOperation.removeRelationship(from: current, group: previous, index: 0))
        try await fixture.run(.removeRelationship(from: current, group: group, index: 1))
        let removed = try await reopen(fixture)
        let remaining = try XCTUnwrap(removed[path])
        XCTAssertFalse(removed.neighborhood(for: target).references.flatMap(\.notes).contains { $0.path == path })
        let last = try XCTUnwrap(InspectorSnapshot(note: remaining).group(for: "belongs_to"))
        XCTAssertEqual(last.values, previous.values)
        try await fixture.run(.removeRelationship(from: remaining, group: last, index: 0))
        let cleared = try await reopen(fixture)
        XCTAssertNil(cleared[path]?.property(previous.key))
        XCTAssertEqual(cleared[path]?.body, source.body)
        XCTAssertEqual(try fixture.bytes(target.path), Data(target.source.utf8))
    }

    private func reopen(_ fixture: OperationFixture) async throws -> Library {
        let snapshot = try await VaultDisk(root: fixture.root, home: fixture.home).snapshot()
        let catalog = try VaultOperationCatalog(snapshot, root: fixture.root, alias: nil)
        return Library(notes: snapshot.files.compactMap { catalog.note($0.path) })
    }
}
