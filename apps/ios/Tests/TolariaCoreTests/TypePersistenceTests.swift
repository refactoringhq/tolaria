import XCTest
@testable import TolariaCore

final class TypePersistenceTests: XCTestCase {
    let source = "---\r\ntype: Type\r\n---\r\n# Procedure\r\n"
    let instance = "---\ntype: Procedure\n---\n# Job\n[[procedure]]\n"

    func testInterruptedRenameReplaysOnceAndRestoresExactSourcesOnUndo() async throws {
        let fixture = try prepared()
        defer { try? fixture.close() }
        let notes = try await indexed(fixture)
        let definition = try XCTUnwrap(notes.compactMap(TypeDefinition.init).first)
        var draft = TypeDraft(name: "Procedure", definition: definition)
        draft.name = "Playbook"
        let change = try TypeMutation.save(draft, in: notes, now: .distantFuture)
        let interrupted = VaultOperations(root: fixture.root, home: fixture.home) { _ in
            throw CocoaError(.fileWriteUnknown)
        }
        let snapshot = try await fixture.disk.snapshot()
        do {
            try await interrupted.perform(.editType(change), expecting: snapshot)
            XCTFail("The interrupted transfer completed")
        } catch CocoaError.fileWriteUnknown {}
        try await fixture.operations.recover()
        try await assertRenamed(fixture)
        let again = try await fixture.operations.recover()
        XCTAssertTrue(again.changedPaths.isEmpty)
        let undone = try await fixture.operations.undo()
        XCTAssertFalse(undone.canUndo)
        XCTAssertEqual(try fixture.bytes("job.md"), Data(instance.utf8))
        XCTAssertEqual(try fixture.bytes("procedure.md"), Data(source.utf8))
        XCTAssertFalse(fixture.exists("playbook.md"))
        try await fixture.operations.redo()
        try await assertRenamed(fixture)
    }

    func testDeletingDefinitionKeepsInstancesAndCanBeReversedAfterReopening() async throws {
        let fixture = try prepared()
        defer { try? fixture.close() }
        try await fixture.run(.delete(path: "procedure.md"))
        let visible = try await indexed(fixture)
        XCTAssertEqual(visible.map(\.type), ["Procedure"])
        XCTAssertTrue(visible.compactMap(TypeDefinition.init).isEmpty)
        let relaunched = VaultOperations(root: fixture.root, home: fixture.home)
        try await relaunched.undo()
        XCTAssertEqual(try fixture.bytes("procedure.md"), Data(source.utf8))
        XCTAssertEqual(try fixture.bytes("job.md"), Data(instance.utf8))
        let restored = try await indexed(fixture)
        XCTAssertEqual(restored.compactMap(TypeDefinition.init).map(\.name), ["Procedure"])
    }

    func testMissingLastDocumentLeavesTheWholeBatchAndPriorHistoryUntouched() async throws {
        let fixture = try prepared()
        defer { try? fixture.close() }
        try await fixture.run(.createFolder(path: "Keep"))
        for action in [VaultBulkAction.archive, .delete, .organize, .restore] {
            await expectVaultError {
                try await fixture.run(.bulk(paths: ["job.md", "deleted.md"], action: action))
            }
            XCTAssertEqual(try fixture.bytes("job.md"), Data(instance.utf8))
        }
        let undo = try await fixture.operations.undo()
        XCTAssertFalse(undo.canUndo)
        XCTAssertFalse(fixture.exists("Keep"))
    }

    func testReorderingInferredTypesPersistsAcrossRelaunchAndUndo() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        for kind in ["Book", "Movie", "Song"] {
            try fixture.save("\(kind)-item.md", "---\ntype: \(kind)\n---\n# Sample")
        }
        let notes = try await indexed(fixture)
        let sections = TypeCollection(notes: notes).visible
        let move = try TypeMutation.move("Book", offset: 1, sections: sections, notes: notes)
        try await fixture.run(.editType(move))
        let reordered = try await indexed(fixture)
        XCTAssertEqual(TypeCollection(notes: reordered).visible.map(\.name), ["Movie", "Book", "Song"])
        let relaunched = VaultOperations(root: fixture.root, home: fixture.home)
        try await relaunched.undo()
        let original = try await indexed(fixture)
        XCTAssertEqual(original.count, 3)
        XCTAssertEqual(TypeCollection(notes: original).visible.map(\.name), ["Book", "Movie", "Song"])
    }

    private func prepared() throws -> OperationFixture {
        let fixture = try OperationFixture()
        try fixture.save("procedure.md", source)
        try fixture.save("job.md", instance)
        return fixture
    }

    private func indexed(_ fixture: OperationFixture) async throws -> [Note] {
        let snapshot = try await VaultDisk(root: fixture.root, home: fixture.home).snapshot()
        let catalog = try VaultOperationCatalog(snapshot, root: fixture.root, alias: nil)
        return snapshot.files.compactMap { catalog.note($0.path) }
    }

    private func assertRenamed(_ fixture: OperationFixture) async throws {
        let notes = try await indexed(fixture)
        XCTAssertEqual(notes.map(\.path), ["job.md", "playbook.md"])
        XCTAssertEqual(notes.compactMap(TypeDefinition.init).map(\.name), ["Playbook"])
        XCTAssertEqual(notes.first?.type, "Playbook")
        XCTAssertTrue(notes.first?.body.contains("[[playbook]]") == true)
    }
}
