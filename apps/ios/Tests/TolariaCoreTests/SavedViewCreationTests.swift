import XCTest
@testable import TolariaCore

final class SavedViewCreationTests: XCTestCase {
    private let first = "views/first.yml"
    private let prior = ".laputa/views/reading.yaml"
    private let legacy = "# desktop\r\nname: Reading\r\npresentation: {type: kanban}\r\n"
    private let pinned = "name: Pinned\norder: 9 # keep\n"

    func testAppendingAfterUnnumberedViewsSurvivesRestartAndUndoRestoresEveryByte() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(first, pinned)
        try fixture.save(prior, legacy)
        let before = try await reopen(fixture)
        let create = try ViewEdit.save(ViewDraft(name: "New"), replacing: nil, in: before)
        try await fixture.run(.savedView(create))

        let saved = try await reopen(fixture)
        XCTAssertEqual(saved.map(\.name), ["Pinned", "Reading", "New"])
        let existing = try XCTUnwrap(saved.first { $0.path == prior })
        XCTAssertTrue(existing.source.contains("name: Reading\r\npresentation: {type: kanban}\r\n"))
        XCTAssertTrue(try XCTUnwrap(saved.first { $0.path == first }).source.contains("# keep"))
        XCTAssertTrue(try SavedView.sameFiles(saved, create.applying(to: before)))
        XCTAssertTrue(try SavedView.sameFiles(before, create.reversed.applying(to: saved)))

        let restarted = VaultOperations(root: fixture.root, home: fixture.home)
        let result = try await restarted.undo()
        XCTAssertFalse(result.canUndo)
        XCTAssertFalse(fixture.exists("views/new.yml"))
        XCTAssertEqual(try fixture.bytes(first), Data(pinned.utf8))
        XCTAssertEqual(try fixture.bytes(prior), Data(legacy.utf8))
        try await restarted.redo()
        let restored = try await reopen(fixture)
        XCTAssertTrue(SavedView.sameFiles(saved, restored))
    }

    func testChangedNeighborCannotPublishAPartialCreation() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(first, "name: First\norder: 0\n")
        try fixture.save(prior, legacy)
        let before = try await reopen(fixture)
        let create = try ViewEdit.save(ViewDraft(name: "New"), replacing: nil, in: before)
        let external = "name: New owner\norder: 2\n"
        try fixture.save(first, external)
        await expectVaultError { _ = try await fixture.run(.savedView(create)) }
        XCTAssertFalse(fixture.exists("views/new.yml"))
        XCTAssertEqual(try fixture.bytes(prior), Data(legacy.utf8))
        XCTAssertEqual(try fixture.bytes(first), Data(external.utf8))
        let status = try await fixture.operations.recover()
        XCTAssertFalse(status.canUndo)
    }

    func testEditingCreatedViewRetainsItsPathFiltersMembershipAndRejectsStaleSave() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let create = try ViewEdit.save(ViewDraft(name: "Today"), replacing: nil, in: [])
        try await fixture.run(.savedView(create))
        let before = try await reopen(fixture)
        let view = try XCTUnwrap(before.first)
        var draft = ViewDraft(name: "Later", icon: "book", color: "#123456", sort: "title:asc", display: ["Status"])
        draft.filters = RuleGroup(children: [.rule(ViewRule(field: "status", operation: .equals, value: "Open"))])
        let edit = try ViewEdit.save(draft, replacing: view, in: before)
        try await fixture.run(.savedView(edit))
        let saved = try await reopen(fixture)
        XCTAssertEqual(saved.map(\.path), [view.path])
        let current = try XCTUnwrap(saved.first)
        XCTAssertEqual(current.draft, draft)
        let library = Library(notes: [note("Beta", "Open"), note("Closed", "Done"), note("Alpha", "Open")])
        XCTAssertEqual(current.rows(in: library).map(\.title), ["Alpha", "Beta"])
        await expectVaultError { _ = try await fixture.run(.savedView(edit)) }
        XCTAssertEqual(try fixture.bytes(view.path), Data(current.source.utf8))
        try await VaultOperations(root: fixture.root, home: fixture.home).undo()
        XCTAssertEqual(try fixture.bytes(view.path), Data(view.source.utf8))
    }

    func testAppendingPreservesNumberedFlowMappingsAndRejectsLateReorders() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let flow = "{name: First, order: 9}\n"
        try fixture.save(first, flow)
        let numbered = try await reopen(fixture)
        let obsolete = try ViewEdit.save(ViewDraft(name: "New"), replacing: nil, in: numbered)
        try fixture.save(first, "{name: First, order: 15}\n")
        await expectVaultError { _ = try await fixture.run(.savedView(obsolete)) }
        XCTAssertFalse(fixture.exists("views/new.yml"))

        try fixture.save(first, flow)
        try fixture.save(prior, legacy)
        let mixed = try await reopen(fixture)
        let create = try ViewEdit.save(ViewDraft(name: "New"), replacing: nil, in: mixed)
        try await fixture.run(.savedView(create))
        let saved = try await reopen(fixture)
        XCTAssertEqual(saved.map(\.name), ["First", "Reading", "New"])
        XCTAssertEqual(try fixture.bytes(first), Data(flow.utf8))
    }

    func testConflictAfterPublicationKeepsNewViewUndoableAndProtectsExternalOrder() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(prior, legacy)
        let original = try await reopen(fixture)
        let create = try ViewEdit.save(ViewDraft(name: "New"), replacing: nil, in: original)
        let interrupted = VaultOperations(root: fixture.root, home: fixture.home) { step in
            if step == 0 { throw CocoaError(.fileWriteUnknown) }
        }
        let snapshot = try await fixture.disk.snapshot()
        await expectVaultError { try await interrupted.perform(.savedView(create), expecting: snapshot) }
        let published = try fixture.bytes("views/new.yml")
        let updated = legacy + "order: 12\r\n"
        try fixture.save(prior, updated)

        let recovered = try await fixture.operations.recover()
        XCTAssertTrue(recovered.canUndo)
        XCTAssertFalse(recovered.changedPaths.contains(prior))
        XCTAssertEqual(try fixture.bytes(prior), Data(updated.utf8))
        XCTAssertEqual(try fixture.bytes("views/new.yml"), published)
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        let settled = try await reopened.recover()
        XCTAssertFalse(settled.resumedAction)
        try await reopened.undo()
        XCTAssertFalse(fixture.exists("views/new.yml"))
        XCTAssertEqual(try fixture.bytes(prior), Data(updated.utf8))
        try await reopened.redo()
        XCTAssertEqual(try fixture.bytes("views/new.yml"), published)
        XCTAssertEqual(try fixture.bytes(prior), Data(updated.utf8))
    }

    func testAppendingAtTheIntegerLimitKeepsEachIdentityWithoutOverflow() throws {
        let highest = try SavedView(path: first, source: "name: First\norder: \(Int.max - 1)\n")
        let older = try SavedView(path: prior, source: legacy)
        let before = [highest, older]
        let edit = try ViewEdit.save(ViewDraft(name: "New"), replacing: nil, in: before)
        let after = try edit.applying(to: before)
        XCTAssertEqual(after.map(\.path), [first, prior, "views/new.yml"])
        XCTAssertEqual(after.map(\.order), [0, 1, 2])
        XCTAssertTrue(try SavedView.sameFiles(before, edit.reversed.applying(to: after)))
    }

    func testFirstCreationCannotIgnoreAnotherWritersNewView() throws {
        let create = try ViewEdit.save(ViewDraft(name: "New"), replacing: nil, in: [])
        let foreign = try SavedView(path: first, source: pinned)
        XCTAssertThrowsError(try create.applying(to: [foreign]))
    }

    func testUnnumberedFlowMappingRetainsDesktopFieldsAndComments() throws {
        let raw = "  {name: Reading, presentation: {type: kanban}, future: [1, 2]} # keep\r\n"
        let view = try SavedView(path: prior, source: raw)
        let edit = try ViewEdit.save(ViewDraft(name: "New"), replacing: nil, in: [view])
        let after = try edit.applying(to: [view])
        XCTAssertEqual(after.map(\.name), ["Reading", "New"])
        XCTAssertEqual(after.first?.source, "  {order: 0, " + raw.dropFirst(3))
        XCTAssertTrue(try SavedView.sameFiles([view], edit.reversed.applying(to: after)))
    }

    private func note(_ title: String, _ status: String) -> Note {
        Note(path: title + ".md", source: "---\nstatus: \(status)\n---\n# \(title)", modified: .distantPast)
    }

    private func reopen(_ fixture: OperationFixture) async throws -> [SavedView] {
        let snapshot = try await VaultDisk(root: fixture.root, home: fixture.home).snapshot()
        return SavedView.read(from: snapshot.files)
    }
}
