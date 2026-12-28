import XCTest
@testable import TolariaCore

final class RemovalRecoveryTests: XCTestCase {
    let source = "---\r\ntype: Book\r\n---\r\n# One 📚\r\n"

    func testRestoringANotePreservesANewOccupantThenAllowsRetry() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let path = "Notes/Book.md"
        try fixture.save(path, source)
        try await fixture.run(.delete(path: path))
        XCTAssertFalse(fixture.exists(path))
        try fixture.save(path, "# Occupied")
        await expectVaultError { _ = try await self.reopen(fixture).undo() }
        XCTAssertEqual(try fixture.bytes(path), Data("# Occupied".utf8))
        try moveAside(path, in: fixture)
        let result = try await reopen(fixture).undo()
        XCTAssertEqual(result.restoredNote, path)
        XCTAssertEqual(try fixture.bytes(path), Data(source.utf8))
        let files = try await VaultDisk(root: fixture.root, home: fixture.home).snapshot().files
        XCTAssertEqual(files.map(\.path).sorted(), [path, "other.md"])
        XCTAssertEqual(try fixture.bytes("other.md"), Data("# Occupied".utf8))
    }

    func testDeletingAFolderRejectsNewContentsAndRestoringProtectsAReplacement() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("Notes/Book.md", source)
        let prior = try await fixture.disk.snapshot()
        let binary = Data([0, 255, 17])
        try fixture.save("Notes/Photo.png", binary)
        let action = VaultOperation.delete(path: "Notes")
        await expectVaultError { _ = try await fixture.operations.perform(action, expecting: prior) }
        XCTAssertEqual(try fixture.bytes("Notes/Photo.png"), binary)
        XCTAssertEqual(try fixture.bytes("Notes/Book.md"), Data(source.utf8))
        try await fixture.run(action)
        XCTAssertFalse(fixture.exists("Notes"))
        try fixture.save("Notes/New.md", "Keep")
        await expectVaultError { _ = try await self.reopen(fixture).undo() }
        XCTAssertEqual(try fixture.bytes("Notes/New.md"), Data("Keep".utf8))
        XCTAssertFalse(fixture.exists("Notes/Book.md"))
        try moveAside("Notes", in: fixture, destination: "Incoming")
        try await reopen(fixture).undo()
        XCTAssertEqual(try fixture.bytes("Notes/Photo.png"), binary)
        XCTAssertEqual(try fixture.bytes("Notes/Book.md"), Data(source.utf8))
        XCTAssertEqual(try fixture.bytes("Incoming/New.md"), Data("Keep".utf8))
    }

    func testViewDeletionRejectsAReplacementEvenAtTheSamePath() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let path = "views/one.yml"
        let view = try SavedView(path: path, source: "name: One\norder: 1\n")
        try fixture.save(path, view.source)
        let action = VaultOperation.savedView(.delete(view))
        let external = "name: Two\norder: 2\n"
        try fixture.save(path, external)
        await expectVaultError { _ = try await fixture.run(action) }
        XCTAssertEqual(try fixture.bytes(path), Data(external.utf8))
        let state = try await reopen(fixture).recover()
        XCTAssertFalse(state.canUndo)
    }

    func testTypeCreationAndMetadataEditSurviveReopenAndRejectStaleSave() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let create = try TypeMutation.save(TypeDraft(name: "Book"), in: [], now: .distantPast)
        try await fixture.run(.editType(create))
        let definition = try await readBook(fixture)
        XCTAssertThrowsError(try TypeMutation.save(TypeDraft(name: "book"), in: [definition.note], now: .distantPast))
        var draft = TypeDraft(name: "Book", definition: definition)
        draft.label = "Library"
        draft.icon = "book"
        draft.color = "#229944"
        draft.sort = "property:Rating:desc"
        draft.display = ["Rating", "Author"]
        draft.template = "## Notes\n- [ ] Read\n"
        try draft.upsert(TypeField(key: "Rating", value: "4"))
        try draft.upsert(TypeField(key: "Author", links: ["[[Ada]]"]))
        let edit = try TypeMutation.save(draft, in: [definition.note], now: .distantPast)
        try await fixture.run(.editType(edit))
        let saved = try await readBook(fixture)
        XCTAssertEqual(saved.label, draft.label)
        XCTAssertEqual(saved.icon, draft.icon)
        XCTAssertEqual(saved.color, draft.color)
        XCTAssertEqual(saved.listPropertiesDisplay, draft.display)
        XCTAssertEqual(saved.sort, draft.sort)
        let instance = try NoteFactory.make(title: "Hello", type: "Book", folder: nil,
                                            notes: [saved.note], now: .distantFuture)
        XCTAssertEqual(instance.field("Rating"), "4")
        XCTAssertEqual(instance.property("Author")?.items, ["[[Ada]]"])
        XCTAssertTrue(instance.body.hasSuffix(draft.template))
        await expectVaultError { _ = try await fixture.run(.editType(edit)) }
        XCTAssertEqual(try fixture.bytes(saved.note.path), Data(saved.note.source.utf8))
        try await reopen(fixture).undo()
        XCTAssertEqual(try fixture.bytes(definition.note.path), Data(definition.note.source.utf8))
    }

    private func readBook(_ fixture: OperationFixture) async throws -> TypeDefinition {
        let snapshot = try await VaultDisk(root: fixture.root, home: fixture.home).snapshot()
        let catalog = try VaultOperationCatalog(snapshot, root: fixture.root, alias: nil)
        return try XCTUnwrap(catalog.note("book.md").flatMap(TypeDefinition.init))
    }

    private func reopen(_ fixture: OperationFixture) -> VaultOperations {
        VaultOperations(root: fixture.root, home: fixture.home)
    }

    private func moveAside(_ path: String, in fixture: OperationFixture, destination: String = "other.md") throws {
        try FileManager.default.moveItem(at: fixture.root.appending(path: path),
                                         to: fixture.root.appending(path: destination))
    }
}
