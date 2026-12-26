import XCTest
@testable import TolariaCore

final class ViewEditTests: XCTestCase {
    let source = """
    # custom fields
    name: Personal
    color: '#AABBCC'
    icon: book
    order: 4
    filters:
      all:
      - field: type
        op: equals
        value: Note
    presentation:
      type: kanban
      stagesByGroup: {team: [Review, Done]} # future stage data
    unknown: {property: 123}
    """

    func testUndoCanSurviveLayoutOnlyRefreshButNotExternalViewEdits() throws {
        let current = try SavedView(path: "views/x.yml", source: "name: Café")
        let reloaded = try SavedView(path: current.path, source: current.source)
        let external = try SavedView(path: current.path, source: "name: Cafe\u{0301}")
        XCTAssertTrue(SavedView.sameFiles([current], [reloaded]))
        XCTAssertFalse(SavedView.sameFiles([current], [external]))
        XCTAssertFalse(SavedView.sameFiles([current], []))
    }

    func testReadOneLevelOnlyWithStableFileTieBreak() {
        let paths = ["views/z.yml", "views/sub/nested.yml", "other/ignore.yml", ".laputa/views/a.yaml"]
        let files = paths.map { VaultFile(path: $0, source: source, modified: .distantPast) }
        XCTAssertEqual(SavedView.read(from: files).map(\.path), [paths[3], paths[0]])
    }

    func testRenameAndConfigureDisplayPreserveUnrelatedOriginalYaml() throws {
        let original = try SavedView(path: ".laputa/views/mine.yaml", source: source)
        var draft = original.draft
        draft.name = "Changed: 1"
        draft.display = ["Status", "🕐", "A, B"]
        draft.sort = "property:A, B:asc"
        let update = try ViewEdit.save(draft, replacing: original, in: [original])
        let changed = try XCTUnwrap(update.applying(to: [original]).first)
        XCTAssertEqual(changed.path, original.path)
        XCTAssertEqual(changed.draft, draft)
        XCTAssertTrue(changed.source.contains("stagesByGroup: {team: [Review, Done]} # future stage data"))
        XCTAssertTrue(changed.source.contains("unknown: {property: 123}"))
        XCTAssertTrue(changed.source.contains("value: Note"))
        XCTAssertEqual(try update.reversed.applying(to: [changed]).first?.source, source)
        XCTAssertTrue(try ViewEdit.delete(changed).applying(to: [changed]).isEmpty)
    }

    func testCollisionSafeFilenamesAndDenseReorder() throws {
        let old = try SavedView(path: "views/CAFÉ.yml", source: source)
        let draft = ViewDraft(name: "Ｃafé: 🍷")
        let create = try ViewEdit.save(draft, replacing: nil, in: [old])
        let list = try create.applying(to: [old])
        let made = try XCTUnwrap(list.last)
        XCTAssertEqual(made.path, "views/café-2.yml")
        XCTAssertEqual(made.order, 5)
        let move = try ViewEdit.move(made, offset: -1, in: list)
        XCTAssertEqual(move.paths, [made.path, old.path])
        XCTAssertEqual(move.reversed.paths, [old.path, made.path])
        let moved = try move.applying(to: list)
        XCTAssertEqual(moved.map(\.order), [0, 1])
        XCTAssertEqual(moved.map(\.name), [draft.name, old.name])
        XCTAssertEqual(try move.reversed.applying(to: moved).map(\.source), list.map(\.source))
        XCTAssertThrowsError(try ViewEdit.move(made, offset: 1, in: list))
        let device = try ViewEdit.save(ViewDraft(name: "COM1"), replacing: nil, in: [])
        XCTAssertEqual(try device.applying(to: []).first?.path, "views/com1-view.yml")
    }

    func testFieldChangesPreserveCRLFHeaderCommentsAndDesktopBoard() throws {
        let raw = "name: One # user setting\r\nfilters: {all: []}\r\npresentation: {type: kanban}\r\n"
        let original = try SavedView(path: "views/example.yml", source: raw)
        var draft = original.draft
        draft.name = "Two"
        draft.filters = RuleGroup(children: [.rule(ViewRule(field: "Tags", operation: .nonempty))])
        let edit = try ViewEdit.save(draft, replacing: original, in: [original])
        let changed = try XCTUnwrap(edit.applying(to: [original]).first)
        XCTAssertEqual(changed.draft, draft)
        XCTAssertTrue(changed.source.contains("# user setting\r\n"))
        XCTAssertTrue(changed.source.hasSuffix("presentation: {type: kanban}\r\n"))
        XCTAssertFalse(changed.source.replacingOccurrences(of: "\r\n", with: "").contains("\n"))
    }

    func testRejectInvalidInputsAndProtectAmbiguousYaml() throws {
        XCTAssertThrowsError(try ViewEdit.save(ViewDraft(name: "   "), replacing: nil, in: []))
        XCTAssertThrowsError(try SavedView(path: "views/v.yml", source: "name: One\nname: Two"))
        let view = try SavedView(path: "views/v.yml", source: "{name: One, unknown: true}")
        var changed = view.draft
        changed.name = "Two"
        XCTAssertThrowsError(try ViewEdit.save(changed, replacing: view, in: [view]))
    }

    func testDiskCreationUndoAndConflictDuringBatchAreReversible() async throws {
        let fixture = try VaultStorageFixture(self)
        try FileManager.default.createDirectory(at: fixture.root, withIntermediateDirectories: true)
        let disk = fixture.disk
        let operations = VaultOperations(root: fixture.root, home: fixture.home)
        let first = try ViewEdit.save(ViewDraft(name: "A"), replacing: nil, in: [])
        try await operations.perform(.savedView(first), expecting: disk.snapshot())
        let list = try first.applying(to: [])
        let second = try ViewEdit.save(ViewDraft(name: "B"), replacing: nil, in: list)
        try await operations.perform(.savedView(second), expecting: disk.snapshot())
        let two = try second.applying(to: list)
        let move = try ViewEdit.move(two[1], offset: -1, in: two)
        try await disk.write(two[0].path, source: "external", expecting: two[0].source)
        await expectVaultError { _ = try await operations.perform(.savedView(move), expecting: disk.snapshot()) }
        let untouched = try await disk.read(two[1].path)
        XCTAssertEqual(untouched, two[1].source)
        try await operations.undo()
        let snapshot = try await disk.snapshot()
        XCTAssertEqual(snapshot.files.map(\.source), ["external"])
    }

    func testOpenLegacyViewsWithoutScanningOtherHiddenFolders() async throws {
        let fixture = try VaultStorageFixture(self)
        let path = "Documents/Local Vaults/desk/"
        try fixture.write(source, to: path + ".laputa/views/old.yaml")
        try fixture.write("Private", to: path + ".laputa/private.md")
        let snapshot = try await fixture.disk.snapshot()
        XCTAssertEqual(snapshot.files.map(\.path), [".laputa/views/old.yaml"])
    }
}
