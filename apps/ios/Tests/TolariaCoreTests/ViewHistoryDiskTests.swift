import XCTest
@testable import TolariaCore

final class ViewHistoryDiskTests: XCTestCase {
    let source = "name: One\r\norder: 9\r\n# future field\r\ncolor: '#112233'\r\n"
    let path = ".laputa/views/one.yaml"

    func testLegacyDeleteUndoAcrossLaunchAndRedoOnlyMoveTheChosenFile() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, source)
        try fixture.save(".laputa/private.md", "Keep")
        let view = try SavedView(path: path, source: source)
        let result = try await fixture.run(.savedView(.delete(view)))
        XCTAssertEqual(result.deleted, [path])
        XCTAssertFalse(fixture.exists(path))
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        let undo = try await reopened.undo()
        XCTAssertTrue(undo.canRedo)
        XCTAssertEqual(try fixture.bytes(path), Data(source.utf8))
        let restored = try await fixture.disk.snapshot()
        XCTAssertEqual(SavedView.read(from: restored.files).map(\.path), [path])
        _ = try await reopened.redo()
        XCTAssertFalse(fixture.exists(path))
        XCTAssertEqual(try fixture.bytes(".laputa/private.md"), Data("Keep".utf8))
    }

    func testMixedOrderAndLegacyChangesUndoAsDistinctSteps() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let other = "name: Two\norder: 12\n# keep me\n"
        try fixture.save(path, source)
        try fixture.save("views/two.yml", other)
        let first = try SavedView(path: path, source: source)
        let second = try SavedView(path: "views/two.yml", source: other)
        let list = [first, second]
        let move = try ViewEdit.move(second, offset: -1, in: list)
        let changed = try await fixture.run(.savedView(move))
        XCTAssertEqual(changed.changedPaths, [first.path, second.path])
        let moved = try move.applying(to: list)
        var draft = moved[1].draft
        draft.name = "Renamed"
        let edit = try ViewEdit.save(draft, replacing: moved[1], in: moved)
        try await fixture.run(.savedView(edit))
        let relaunch = VaultOperations(root: fixture.root, home: fixture.home)
        _ = try await relaunch.undo()
        XCTAssertEqual(try fixture.bytes(path), Data(moved[1].source.utf8))
        _ = try await relaunch.undo()
        XCTAssertEqual(try fixture.bytes(path), Data(source.utf8))
        XCTAssertEqual(try fixture.bytes(second.path), Data(other.utf8))
        _ = try await relaunch.redo()
        let current = try await fixture.disk.snapshot()
        XCTAssertEqual(SavedView.read(from: current.files).map(\.path), [second.path, path])
    }

    func testFirstSaveUndoRefusesToMoveNewSiblingFiles() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let create = try ViewEdit.save(ViewDraft(name: "One"), replacing: nil, in: [])
        try await fixture.run(.savedView(create))
        let view = try XCTUnwrap(create.applying(to: []).first)
        try fixture.save("views/new.txt", "External")
        await expectVaultError { _ = try await fixture.operations.undo() }
        XCTAssertEqual(try fixture.bytes("views/new.txt"), Data("External".utf8))
        XCTAssertEqual(try fixture.bytes(view.path), Data(view.source.utf8))
    }
}
