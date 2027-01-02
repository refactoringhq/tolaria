import XCTest
@testable import TolariaCore

final class TrashRecoveryTests: XCTestCase {
    private let path = "Notes/June.md"
    private let source = "\u{FEFF}---\r\ntype: Note\r\n---\r\n# Café 🪴\r\n"

    func testListDeletionSurvivesRestartAndRestoresExactMarkdownAfterUnrelatedEdits() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, source)
        let note = Note(path: path, source: source, modified: Date())
        let deletion = try await PreparedDeletion([note], on: fixture.disk)
        try await fixture.operations.perform(.deletion(deletion))
        try await fixture.run(.createFolder(path: "Keep"))
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        let items = try await reopened.trashItems()
        let item = try XCTUnwrap(items.first)
        XCTAssertEqual(items.count, 1)
        let preview = try await reopened.trashNote(item)
        XCTAssertEqual(Data(preview.source.utf8), Data(source.utf8))
        try await reopened.restoreTrash(item, to: path)
        XCTAssertEqual(try fixture.bytes(path), Data(source.utf8))
        XCTAssertTrue(fixture.exists("Keep"))
        try await assertEmpty(reopened)
        try await reopened.undo()
        let restored = try await reopened.trashItems()
        XCTAssertEqual(restored, items)
        XCTAssertFalse(fixture.exists(path))
        try await reopened.redo()
        try await assertEmpty(reopened)
        XCTAssertEqual(try fixture.bytes(path), Data(source.utf8))
    }

    func testReplacementDoesNotGetOverwrittenAndPurgeCannotRedoARestore() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, source)
        try await fixture.run(.delete(path: path))
        let operations = fixture.operations
        let entries = try await operations.trashItems()
        let item = try XCTUnwrap(entries.first)
        try fixture.save(path, "# Other")
        await expectVaultError { try await operations.restoreTrash(item, to: self.path) }
        let proposal = try await operations.trashDestination(item)
        XCTAssertNotEqual(proposal.path, path)
        try await operations.restoreTrash(item, to: proposal.path)
        XCTAssertEqual(try fixture.bytes(path), Data("# Other".utf8))
        XCTAssertEqual(try fixture.bytes(proposal.path), Data(source.utf8))
        try await operations.undo()
        let purge = try await operations.purgeTrash(item)
        XCTAssertFalse(purge.canRedo)
        XCTAssertFalse(purge.canUndo)
        try await assertEmpty(operations)
        await expectVaultError { try await operations.restoreTrash(item, to: proposal.path) }
        XCTAssertFalse(fixture.exists(proposal.path))
        XCTAssertEqual(try fixture.bytes(path), Data("# Other".utf8))
    }

    func testPurgingOneItemLeavesItsSiblingAndCannotBeUndone() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, source)
        try fixture.save("Other.md", "other")
        try await fixture.run(.bulk(paths: [path, "Other.md"], action: .delete))
        let items = try await fixture.operations.trashItems()
        let first = try XCTUnwrap(items.first { $0.path == path })
        let second = try XCTUnwrap(items.first { $0.path == "Other.md" })
        let deletion = try await fixture.operations.purgeTrash(first)
        XCTAssertTrue(deletion.canUndo)
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        let remaining = try await reopened.trashItems()
        XCTAssertEqual(remaining, [second])
        try await reopened.restoreTrash(second, to: second.path)
        XCTAssertEqual(try fixture.bytes(second.path), Data("other".utf8))
        XCTAssertFalse(fixture.exists(path))
    }

    func testDiscardAndAttachmentRemovalNeverAppearAsDeletedNotes() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, source)
        _ = try await fixture.operations.discard(Note(path: path, source: source, modified: Date()))
        try fixture.save("icon.png", Data([1, 2]))
        try await fixture.run(.delete(path: "icon.png"))
        try await assertEmpty(fixture.operations)
    }

    func testFolderRemovalRestoresANestedNoteOnlyAfterChoosingAFallback() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, source)
        try await fixture.run(.delete(path: "Notes"))
        let items = try await fixture.operations.trashItems()
        let item = try XCTUnwrap(items.first)
        XCTAssertEqual(item.path, path)
        let proposal = try await fixture.operations.trashDestination(item)
        XCTAssertEqual(proposal.reason, .missingFolder)
        XCTAssertEqual(proposal.path, "June.md")
        try await fixture.operations.restoreTrash(item, to: proposal.path)
        XCTAssertEqual(try fixture.bytes(proposal.path), Data(source.utf8))
        XCTAssertFalse(fixture.exists("Notes"))
    }

    func testVaultRootReplacementDoesNotInheritTrashOrOldRestoreRequests() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, source)
        try await fixture.run(.delete(path: path))
        let before = try await fixture.operations.trashItems()
        let item = try XCTUnwrap(before.first)
        try FileManager.default.moveItem(at: fixture.root, to: fixture.home.appending(path: "other"))
        try FileManager.default.createDirectory(at: fixture.root, withIntermediateDirectories: false)
        try await assertEmpty(fixture.operations)
        await expectVaultError { _ = try await fixture.operations.trashNote(item) }
        await expectVaultError { try await fixture.operations.restoreTrash(item, to: self.path) }
        await expectVaultError { try await fixture.operations.undo() }
        XCTAssertFalse(fixture.exists(path))
    }

    func testExpiredUndoDoesNotRemoveTrashAndRestorationCanStillBeUndone() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, source)
        try await fixture.run(.delete(path: path))
        for index in 1...101 {
            let other = Note(path: "Other-\(index).md", source: "other", modified: Date())
            _ = try await fixture.operations.create([other])
        }
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        let entries = try await reopened.trashItems()
        let item = try XCTUnwrap(entries.first)
        try await reopened.restoreTrash(item, to: path)
        XCTAssertEqual(try fixture.bytes(path), Data(source.utf8))
        try await reopened.undo()
        let visible = try await reopened.trashItems()
        XCTAssertEqual(visible, [item])
        XCTAssertTrue(fixture.exists("Other-101.md"))
    }

    private func assertEmpty(_ operations: VaultOperations) async throws {
        let items = try await operations.trashItems()
        XCTAssertTrue(items.isEmpty)
    }
}
