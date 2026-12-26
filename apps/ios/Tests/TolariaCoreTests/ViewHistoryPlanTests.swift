import XCTest
@testable import TolariaCore

final class ViewHistoryPlanTests: XCTestCase {
    let source = "name: One\r\norder: 9\r\n# future field\r\ncolor: '#112233'\r\n"
    let path = "views/one.yml"

    func testFirstSaveStagesMissingFolderWithoutExposingAPartialView() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let edit = try ViewEdit.save(ViewDraft(name: "One"), replacing: nil, in: [])
        let plan = try await plan(edit, fixture)
        XCTAssertEqual(plan.created, ["views", path])
        XCTAssertEqual(plan.transfers.count, 1)
        XCTAssertTrue(plan.edits.isEmpty)
        XCTAssertFalse(fixture.exists("views"))
        guard case .archive(let id) = plan.transfers.first?.source else { return XCTFail("No staged directory") }
        let staged = fixture.home.appending(path: id.uuidString).appending(path: "one.yml")
        XCTAssertEqual(try Data(contentsOf: staged), Data(try XCTUnwrap(edit.applying(to: []).first).source.utf8))
    }

    func testCreateInsideExistingFolderAndDeleteHaveOppositeTransfers() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("views/unrelated.txt", "Keep")
        let create = try ViewEdit.save(ViewDraft(name: "One"), replacing: nil, in: [])
        let first = try await plan(create, fixture)
        XCTAssertEqual(first.created, [path])
        XCTAssertEqual(first.transfers.count, 1)
        try fixture.save(path, source)
        let view = try SavedView(path: path, source: source)
        let deletion = try await plan(.delete(view), fixture)
        XCTAssertEqual(deletion.deleted, [path])
        XCTAssertEqual(deletion.transfers.count, 1)
        XCTAssertEqual(try fixture.bytes("views/unrelated.txt"), Data("Keep".utf8))
        XCTAssertEqual(try fixture.bytes(path), Data(source.utf8))
    }

    func testReorderIsAByteCheckedSinglePlanAndConflictsDoNotPartiallyWrite() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let second = "views/two.yaml"
        let other = "name: Two\norder: 3\n# keep me\n"
        try fixture.save(path, source)
        try fixture.save(second, other)
        let views = [try SavedView(path: path, source: source), try SavedView(path: second, source: other)]
        let change = try ViewEdit.move(views[1], offset: -1, in: views)
        let result = try await plan(change, fixture)
        let saved = try JSONDecoder().decode(VaultOperationPlan.self, from: JSONEncoder().encode(result))
        XCTAssertEqual(saved.edits.map(\.path), [second, path])
        let first = try XCTUnwrap(saved.edits.first)
        XCTAssertEqual(first.before, Data(other.utf8))
        XCTAssertTrue(String(data: first.after, encoding: .utf8)?.contains("# keep me") == true)
        try fixture.save(second, "name: External")
        await expectVaultError { _ = try await self.plan(change, fixture) }
        XCTAssertEqual(try fixture.bytes(second), Data("name: External".utf8))
        XCTAssertEqual(try fixture.bytes(path), Data(source.utf8))
    }

    func testRejectsStaleDeleteProtectedFoldersAndCreationOfLegacyPaths() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, source)
        let stale = try SavedView(path: path, source: "name: Stale")
        await expectVaultError { _ = try await self.plan(.delete(stale), fixture) }
        for file in [".git/config", ".laputa/secret.yml", "views/sub/one.yaml", "private.yml", ".laputa/views/x.yml"] {
            let item = try SavedView(path: file, source: source)
            await expectVaultError { _ = try await self.plan(.delete(item).reversed, fixture) }
        }
        XCTAssertEqual(try fixture.bytes(path), Data(source.utf8))
        XCTAssertFalse(fixture.exists(".laputa"))
    }

    func testUndoRestoresOnlyThePreviouslySelectedIdentity() throws {
        let first = try SavedView(path: path, source: source)
        let other = try SavedView(path: "views/other.yml", source: "name: One")
        let deleted = VaultChange(moved: [:], deleted: [path], changedPaths: [path], canUndo: true, canRedo: false)
        let restored = VaultChange(moved: [:], deleted: [], changedPaths: [path], canUndo: false, canRedo: true)
        var selection = SavedViewSelection()
        XCTAssertNil(selection.refresh(first, scope: .view(path), views: [other], change: deleted))
        let preference = VaultChange(moved: [:], deleted: [], changedPaths: [], canUndo: true,
                                     canRedo: false, preferencesUpdated: true)
        XCTAssertNil(selection.refresh(nil, scope: .all, views: [other], change: preference))
        let result = selection.refresh(nil, scope: .all, views: [other, first], change: restored)
        XCTAssertEqual(result?.path, path)
        XCTAssertNil(selection.refresh(first, scope: .view(path), views: [other], change: deleted))
        let current = selection.refresh(other, scope: .view(other.name), views: [other, first], change: restored)
        XCTAssertEqual(current?.path, other.path)
        XCTAssertNil(selection.refresh(nil, scope: .all, views: [first], change: restored))
    }

    private func plan(_ edit: ViewEdit, _ fixture: OperationFixture) async throws -> VaultOperationPlan {
        let snapshot = try await fixture.disk.snapshot()
        let catalog = try VaultOperationCatalog(snapshot, root: fixture.root, alias: "Lab")
        return try VaultOperationPlan(action: .savedView(edit), catalog: catalog, record: fixture.home)
    }
}
