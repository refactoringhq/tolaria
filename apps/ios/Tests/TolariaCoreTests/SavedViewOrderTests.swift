import XCTest
@testable import TolariaCore

final class SavedViewOrderTests: XCTestCase {
    private func view(_ slug: String, _ order: Int) throws -> SavedView {
        let source = "name: Reading\r\norder: \(order)\r\n# keep\r\nicon: book\r\n"
        return try SavedView(path: "views/\(slug).yml", source: source)
    }

    func testNameMatchingAnotherFilePathCannotHijackNavigationHistory() throws {
        let other = try view("one", 0)
        let named = try SavedView(path: "views/two.yml", source: "name: views/one.yml\n")
        let renamed = try SavedView(path: named.path, source: "name: Renamed\n")
        let old = CollectionNames(types: [], views: [other, named])
        let updated = CollectionNames(types: [], views: [other, renamed])
        let changes = old.changes(to: updated, moved: [:])
        XCTAssertEqual(changes[.view(named.path)], .view("Renamed"))
        XCTAssertNil(changes[.view(other.path)])
    }

    func testMoveCannotAdoptAnotherVersionAtTheSelectedPath() throws {
        let first = try view("one", 0)
        let selected = try view("two", 1)
        let replacement = try SavedView(path: selected.path, source: selected.source + "color: red\n")
        XCTAssertThrowsError(try ViewEdit.move(selected, offset: -1, in: [first, replacement]))
    }

    func testUnchangedRowsAndNewNeighborsInvalidateTheReorderInBothDirections() throws {
        let untouched = try view("one", 0)
        let second = try view("two", 1)
        let last = try view("three", 2)
        let originals = [untouched, second, last]
        let edit = try ViewEdit.move(last, offset: -1, in: originals)
        XCTAssertEqual(edit.paths, [last.path, second.path])
        let updated = try edit.applying(to: originals)
        XCTAssertEqual(updated.map(\.path), [untouched.path, last.path, second.path])
        let extra = try view("new", 1)
        let changed = try SavedView(path: untouched.path, source: untouched.source + "sort: title\n")
        XCTAssertThrowsError(try edit.applying(to: originals + [extra]))
        XCTAssertThrowsError(try edit.applying(to: [changed, second, last]))
        XCTAssertThrowsError(try edit.applying(to: [second, last]))
        XCTAssertThrowsError(try edit.reversed.applying(to: [changed] + updated.dropFirst()))
        XCTAssertEqual(try edit.reversed.applying(to: updated).map(\.source), originals.map(\.source))
    }

    func testAnotherWriterCannotChangeTheOrderBetweenMenuAndCommit() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let views = try [view("one", 0), view("two", 1), view("three", 2)]
        for row in views { try fixture.save(row.path, row.source) }
        let move = try ViewEdit.move(views[2], offset: -1, in: views)
        let external = views[0].source + "sort: title\r\n"
        try fixture.save(views[0].path, external)
        await expectVaultError { _ = try await fixture.run(.savedView(move)) }
        let state = try await fixture.operations.recover()
        XCTAssertFalse(state.canUndo)
        XCTAssertEqual(try fixture.bytes(views[0].path), Data(external.utf8))
        for row in views.dropFirst() { XCTAssertEqual(try fixture.bytes(row.path), Data(row.source.utf8)) }
    }

    func testUndoAndFinalRedoOfCreationReselectOnlyTheOriginalDefinition() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let create = try ViewEdit.save(ViewDraft(name: "Saved"), replacing: nil, in: [])
        let view = try XCTUnwrap(create.applying(to: []).first)
        let inserted = try await fixture.run(.savedView(create))
        let undone = try await fixture.operations.undo()
        var selection = SavedViewSelection()
        XCTAssertNil(selection.refresh(view, scope: .view(view.path), views: [], change: undone))
        let redo = try await fixture.operations.redo()
        XCTAssertFalse(redo.canRedo)
        XCTAssertEqual(selection.refresh(nil, scope: .all, views: [view], change: redo)?.path, view.path)
        XCTAssertNil(selection.refresh(view, scope: .view(view.path), views: [], change: undone))
        XCTAssertNil(selection.refresh(nil, scope: .all, views: [view], change: inserted))
    }

    func testRestorationPreservesOccupiedPathAndAllowsRetryAfterRestart() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let current = try view("one", 4)
        try fixture.save(current.path, current.source)
        try await fixture.run(.savedView(.delete(current)))
        let restarted = VaultOperations(root: fixture.root, home: fixture.home)
        let replacement = "name: New owner\r\n"
        try fixture.save(current.path, replacement)
        await expectVaultError { _ = try await restarted.undo() }
        XCTAssertEqual(try fixture.bytes(current.path), Data(replacement.utf8))
        try FileManager.default.moveItem(at: fixture.root.appending(path: current.path),
                                         to: fixture.root.appending(path: "views/keeper.yml"))
        let restored = try await restarted.undo()
        XCTAssertTrue(restored.canRedo)
        XCTAssertEqual(try fixture.bytes(current.path), Data(current.source.utf8))
        XCTAssertEqual(try fixture.bytes("views/keeper.yml"), Data(replacement.utf8))
    }

    func testSelectionCannotFollowAnotherViewThatReusesADeletedFilename() throws {
        let current = try view("one", 0)
        let deleted = VaultChange(moved: [:], deleted: [current.path], changedPaths: [current.path],
                                  canUndo: true, canRedo: false)
        let created = VaultChange(moved: [:], deleted: [], changedPaths: [current.path],
                                  canUndo: true, canRedo: false)
        var selection = SavedViewSelection()
        XCTAssertNil(selection.refresh(current, scope: .view(current.path), views: [], change: deleted))
        let replacement = try SavedView(path: current.path, source: "name: Other\n")
        XCTAssertNil(selection.refresh(nil, scope: .all, views: [replacement], change: created))
    }
}
