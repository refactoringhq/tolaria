import XCTest
@testable import TolariaCore

final class SidebarTypeSafetyTests: XCTestCase {
    func testReorderCannotReuseTheOrderOfAnUnchangedNeighborAfterRefresh() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let notes = [definition("Book", 0), definition("Film", 1), definition("Song", 2)]
        for note in notes { try fixture.save(note.path, note.source) }
        let order = TypeCollection(notes: notes).visible
        let move = try TypeMutation.move("Song", offset: -1, sections: order, notes: notes)
        let changed = definition("Book", 4)
        let updated = TypeCollection(notes: [changed] + notes.dropFirst()).visible
        XCTAssertThrowsError(try TypeMutation.verifyOrder(order, current: updated))
        try fixture.save(changed.path, changed.source)
        await expectVaultError { _ = try await fixture.run(.editType(move)) }
        try await assertUnchanged([changed] + notes.dropFirst(), in: fixture)
    }

    func testReorderCannotCreateDefinitionsFromAnObsoleteImplicitSection() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let notes = ["Book", "Song"].map {
            Note(path: $0 + "-item.md", source: "---\ntype: \($0)\n---", modified: .distantPast)
        }
        for note in notes { try fixture.save(note.path, note.source) }
        let order = TypeCollection(notes: notes).visible
        let move = try TypeMutation.move("Book", offset: 1, sections: order, notes: notes)
        let added = Note(path: "other.md", source: "---\ntype: Film\n---", modified: .distantPast)
        try fixture.save(added.path, added.source)
        await expectVaultError { _ = try await fixture.run(.editType(move)) }
        try await assertUnchanged(notes + [added], in: fixture)
    }

    func testRefreshingAnInstanceBodyDoesNotBlockMoveAndUndoAcrossReopen() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let notes = [definition("Book", 0), definition("Film", 1)]
        let path = "draft.md"
        let draft = Note(path: path, source: "---\ntype: Film\n---\nDraft", modified: .distantPast)
        let indexed = notes + [draft]
        for note in indexed { try fixture.save(note.path, note.source) }
        let visible = TypeCollection(notes: indexed).visible
        let move = try TypeMutation.move("Film", offset: -1, sections: visible, notes: indexed)
        let latest = "---\ntype: Film\n---\nEdited while the menu was open"
        try fixture.save(path, latest)
        try await fixture.run(.editType(move))
        let moved = try await visibleTypes(fixture)
        XCTAssertEqual(moved, ["Film", "Book"])
        try await VaultOperations(root: fixture.root, home: fixture.home).undo()
        let restored = try await visibleTypes(fixture)
        XCTAssertEqual(restored, ["Book", "Film"])
        XCTAssertEqual(try fixture.bytes(path), Data(latest.utf8))
        for note in notes { XCTAssertEqual(try fixture.bytes(note.path), Data(note.source.utf8)) }
    }

    func testDeletionRequiresTheDefinitionAndVaultShownAtConfirmation() throws {
        let original = definition("Book", 0)
        let selected = try XCTUnwrap(TypeDefinition(original))
        let replacement = definition("Book", 2)
        let library = Library(notes: [original])
        let target = TypeDeletion(definition: selected, vault: "desk")
        XCTAssertThrowsError(try target.operation(in: "other", library: library))
        XCTAssertThrowsError(try target.operation(in: "desk", library: Library(notes: [replacement])))
        XCTAssertThrowsError(try target.operation(in: "desk", library: Library(notes: [])))
    }

    func testDeletingATypeAndRetryingUndoAfterANameConflict() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let original = definition("Book", 0)
        let target = TypeDeletion(definition: try XCTUnwrap(TypeDefinition(original)), vault: "desk")
        try fixture.save(original.path, original.source)
        let action = try target.operation(in: "desk", library: Library(notes: [original]))
        try await fixture.run(action)
        XCTAssertFalse(fixture.exists(original.path))
        try fixture.save(original.path, "# New note")
        await expectVaultError { _ = try await VaultOperations(root: fixture.root, home: fixture.home).undo() }
        XCTAssertEqual(try fixture.bytes(original.path), Data("# New note".utf8))
        try FileManager.default.moveItem(at: fixture.root.appending(path: original.path),
                                         to: fixture.root.appending(path: "new.md"))
        try await VaultOperations(root: fixture.root, home: fixture.home).undo()
        XCTAssertEqual(try fixture.bytes(original.path), Data(original.source.utf8))
        XCTAssertEqual(try fixture.bytes("new.md"), Data("# New note".utf8))
    }

    func testReplacingTheDefinitionAfterConfirmationCannotArchiveItsReplacement() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let original = definition("Book", 0)
        try fixture.save(original.path, original.source)
        let target = TypeDeletion(definition: try XCTUnwrap(TypeDefinition(original)), vault: "desk")
        let action = try target.operation(in: "desk", library: Library(notes: [original]))
        let snapshot = try await VaultDisk(root: fixture.root, home: fixture.home).snapshot()
        let catalog = try VaultOperationCatalog(snapshot, root: fixture.root, alias: nil)
        let replacement = Note(path: original.path, source: "# Replacement", modified: .distantFuture)
        try fixture.save(replacement.path, replacement.source)
        XCTAssertThrowsError(try VaultOperationPlan(action: action, catalog: catalog, record: fixture.root))
        await expectVaultError { _ = try await fixture.run(action) }
        try await assertUnchanged([replacement], in: fixture)
    }

    func testMoveUsesTheSidebarDefinitionRulesForLowercaseTypeValues() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let mixed = Note(path: "extra.md", source: "---\ntype: type\n---\n# Film", modified: .distantPast)
        let notes = [definition("Book", 0), definition("Song", 1), mixed]
        for note in notes { try fixture.save(note.path, note.source) }
        let library = Library(notes: notes)
        let definitions = library.notes.filter { $0.type == "Type" }.compactMap(TypeDefinition.init)
        let sections = TypeCollection(names: library.types, definitions: definitions).visible
        try TypeMutation.verifyOrder(sections, current: sections)
        let move = try TypeMutation.move("Song", offset: -1, sections: sections, notes: notes)
        let result = try await fixture.run(.editType(move))
        XCTAssertEqual(result.changedPaths, ["book.md", "song.md"])
        XCTAssertEqual(try fixture.bytes(mixed.path), Data(mixed.source.utf8))
    }

    func testReorderCannotWriteToATypeShadowedByANewerDuplicate() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let book = definition("Book", 0)
        let duplicate = Note(path: "copy.md", source: book.source, modified: .distantPast)
        let notes = [book, duplicate, definition("Song", 1)]
        for note in notes { try fixture.save(note.path, note.source) }
        let file = fixture.root.appending(path: duplicate.path)
        let earlier = Date(timeIntervalSince1970: 100)
        try FileManager.default.setAttributes([.modificationDate: earlier], ofItemAtPath: file.path)
        let initial = try await VaultDisk(root: fixture.root, home: fixture.home).snapshot()
        let catalog = try VaultOperationCatalog(initial, root: fixture.root, alias: nil)
        let library = Library(notes: initial.files.compactMap { catalog.note($0.path) })
        let visible = TypeCollection(notes: [book, notes[2]]).visible
        let move = try TypeMutation.move("Song", offset: -1, sections: visible, notes: library.notes)
        let later = Date().addingTimeInterval(60)
        try FileManager.default.setAttributes([.modificationDate: later], ofItemAtPath: file.path)
        await expectVaultError { _ = try await fixture.run(.editType(move)) }
        try await assertUnchanged(notes, in: fixture)
    }

    private func definition(_ name: String, _ order: Int) -> Note {
        let source = "---\ntype: Type\n_order: \(order)\n---\n# \(name)\n"
        return Note(path: name.lowercased() + ".md", source: source, modified: .distantPast)
    }

    private func visibleTypes(_ fixture: OperationFixture) async throws -> [String] {
        let snapshot = try await VaultDisk(root: fixture.root, home: fixture.home).snapshot()
        let catalog = try VaultOperationCatalog(snapshot, root: fixture.root, alias: nil)
        return TypeCollection(notes: snapshot.files.compactMap { catalog.note($0.path) }).visible.map(\.name)
    }

    private func assertUnchanged(_ notes: [Note], in fixture: OperationFixture) async throws {
        let snapshot = try await VaultDisk(root: fixture.root, home: fixture.home).snapshot()
        XCTAssertEqual(snapshot.files.map(\.path).sorted(), notes.map(\.path).sorted())
        for note in notes { XCTAssertEqual(try fixture.bytes(note.path), Data(note.source.utf8)) }
        let state = try await fixture.operations.recover()
        XCTAssertFalse(state.canUndo)
    }
}
