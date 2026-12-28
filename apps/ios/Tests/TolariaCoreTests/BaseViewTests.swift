import XCTest
@testable import TolariaCore

final class BaseViewTests: XCTestCase {
    func testReadingNestedFilesIsOptInAndPreservesOrdinaryViews() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("views/a.yml", "name: One\norder: 9")
        try fixture.save("Bases/二.BASE", "views: [{tolaria: {order: 1}}]")
        try fixture.save("Bases/一.base", "")
        try fixture.save(".trash/old.base", "")
        try fixture.save("Bases/.private.base", "")
        let initial = try await fixture.disk.snapshot(basesEnabled: false)
        XCTAssertEqual(SavedView.read(from: initial.files).map(\.name), ["One"])
        let enabled = try await fixture.disk.snapshot(basesEnabled: true)
        let views = SavedView.read(from: enabled.files)
        XCTAssertEqual(views.map(\.path), ["views/a.yml", "Bases/二.BASE", "Bases/一.base"])
        XCTAssertTrue(views.allSatisfy { $0.warnings.isEmpty })
        XCTAssertEqual(views.last?.destination(uniqueName: true), .view("Bases/一.base"))
    }

    private func note(_ name: String, _ tags: String, _ status: String, _ day: String?, _ time: Double) -> Note {
        let due = day.map { "due: \($0)\n" } ?? ""
        let source = "---\ntags: [\(tags)]\nstatus: \(status)\n\(due)---\n# \(name)"
        return Note(path: name + ".md", source: source, modified: Date(timeIntervalSince1970: time))
    }

    private var library: Library {
        Library(notes: [
            note("alpha", "project, active", "active", "2025-01-10", 10),
            note("beta", "project", "done", "2026-06-01", 20),
            note("gamma", "writing", "draft", nil, 30),
            note("delta", "", "active", "2025-03-01", 40),
            note("epsilon", "writing", "done", "2025-09-01", 50)
        ])
    }

    func testSharedDesktopFiltersAgainstMobileExpectations() throws {
        let expected = [
            "projects": ["beta", "alpha"], "and": ["alpha"], "or": ["epsilon", "gamma", "beta"],
            "not": ["epsilon", "gamma"], "equals": ["delta", "alpha"], "not-equals": ["epsilon", "gamma", "beta"],
            "before": ["delta", "alpha"], "after": ["epsilon", "beta"], "contains": ["delta", "alpha"],
            "is-empty": ["gamma"], "has-property": ["epsilon", "delta", "beta", "alpha"],
            "has-tag": ["epsilon", "gamma", "alpha"], "negation": ["epsilon", "delta", "gamma"],
            "logical-and": ["alpha"], "logical-or": ["epsilon", "beta"], "view-filters": ["alpha"]
        ]
        let notes = library
        for (name, titles) in expected {
            let view = try fixtureView(name)
            XCTAssertTrue(view.warnings.isEmpty, name)
            XCTAssertEqual(view.rows(in: notes).map(\.title), titles, name)
        }
    }

    private func fixtureView(_ name: String) throws -> SavedView {
        SavedView(basePath: name + ".base", content: try XCTUnwrap(Self.samples[name]))
    }

    func testMetadataAndKanbanLayout() throws {
        let projects = try fixtureView("projects")
        XCTAssertEqual(projects.draft.display, ["status", "due"])
        XCTAssertEqual(projects.sort, "modified:desc")
        let board = try fixtureView("tolaria-keys")
        XCTAssertEqual(board.name, "tolaria-keys")
        XCTAssertEqual(board.order, 2)
        XCTAssertEqual(board.draft.icon, "rocket")
        XCTAssertEqual(board.draft.color, "blue")
        XCTAssertEqual(board.sort, "property:priority:asc")
        XCTAssertEqual(board.board?.groupBy, "status")
        XCTAssertEqual(board.board?.columns(library.notes).first { $0.id == "done" }?.collapsed, true)
    }

    func testWarningsDoNotExpandMatches() throws {
        let unsupported = try fixtureView("unsupported-filter")
        XCTAssertEqual(unsupported.warnings, [.filter("file.inFolder(\"Projects\")")])
        XCTAssertTrue(unsupported.rows(in: library).isEmpty)
        let formula = try fixtureView("unsupported-formula")
        XCTAssertEqual(formula.warnings, [
            .formula("days_left: (due - today()).days"), .filter("formula.days_left > 3")
        ])
        XCTAssertTrue(formula.rows(in: library).isEmpty)
        let sources = [
            "filters: {not: ['file.inFolder(\"Private\")']}", "filters: '!(due < today())'",
            "filters: 'status >= 3'", "filters: 'status &&'", "filters: {and: []}\nfilters: {}",
            "filters: 'status == other'", "filters: true", "views: [{filters: [oops]}]",
            "filters: '" + String(repeating: "!", count: 33) + "status'",
            "filters: '" + String(repeating: "status || ", count: 4200) + "status'",
            "filters: [", "---\n{}\n---\n{}", "filters: *bad", "views: !custom []",
            "# " + String(repeating: "é", count: 524_288)
        ]
        for (index, source) in sources.enumerated() {
            let view = SavedView(basePath: "test.base", content: source)
            XCTAssertFalse(view.warnings.isEmpty, "Case \(index)")
            XCTAssertTrue(view.rows(in: library).isEmpty, "Case \(index)")
        }
    }

    func testValidAlternativesAndUnicodePropertiesSurvive() {
        let view = SavedView(basePath: "test.base", content: """
        filters:
          or:
            - 'file.name == "alpha.md" && !note.due.isEmpty()'
            - 'priority > 3'
            - 'note.名前 == "猫"'
        """)
        let cat = note("cat", "", "active\n名前: 猫", nil, 60)
        let notes = Library(notes: library.notes + [cat])
        XCTAssertEqual(view.rows(in: notes).map(\.title), ["cat", "alpha"])
        XCTAssertEqual(view.warnings, [.filter("priority > 3")])
    }

    func testTextPreviewCannotEditBaseSource() throws {
        let asset = try XCTUnwrap(AssetReference("Bases/Work.BASE"))
        XCTAssertEqual(asset.kind, .text)
        XCTAssertTrue(asset.metadata)
        XCTAssertNil(asset.draft(data: Data("filters: status".utf8)))
    }

    func testInvalidBytesDoNotAbortVaultAndExpansionIsBounded() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("Good.base", "filters: status")
        try fixture.save("Damaged.base", Data([0xFF, 0xFE]))
        let repeated = Array(repeating: "*test", count: 40).joined(separator: ", ")
        try fixture.save("Aliases.base", "field: &test status\nfilters: {and: [\(repeated)]}")
        let snapshot = try await fixture.disk.snapshot(basesEnabled: true)
        let views = SavedView.read(from: snapshot.files)
        XCTAssertEqual(views.filter { !$0.warnings.isEmpty }.map(\.name), ["Aliases", "Damaged"])
        XCTAssertEqual(views.filter { $0.rows(in: library).count == 5 }.map(\.name), ["Good"])
    }

    func testBaseFilesAreNeverEditTargetsOrMoveNeighbors() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let source = try XCTUnwrap(Self.samples["projects"])
        try fixture.save("Bases/projects.base", source)
        try fixture.save("views/a.yml", "name: One\norder: 9")
        try fixture.save("views/b.yml", "name: Two\norder: 10")
        let snapshot = try await fixture.disk.snapshot(basesEnabled: true)
        let views = SavedView.read(from: snapshot.files)
        let base = try XCTUnwrap(views.first { !$0.editable })
        let first = try XCTUnwrap(views.first)
        let last = try XCTUnwrap(views.last(where: \.editable))
        XCTAssertNil(PaletteColumns(scope: .view(base.path), view: base))
        XCTAssertThrowsError(try ViewEdit.save(first.draft, replacing: base, in: views))
        XCTAssertTrue(ViewEdit.delete(base).paths.isEmpty)
        XCTAssertThrowsError(try ViewEdit.move(base, offset: -1, in: views))
        XCTAssertThrowsError(try ViewEdit.move(last, offset: 1, in: views))
        let move = try ViewEdit.move(first, offset: 1, in: views)
        XCTAssertEqual(try move.applying(to: views).map(\.name), ["Two", "One", "projects"])
        _ = try await fixture.operations.perform(.savedView(move), expecting: snapshot)
        let moved = try move.applying(to: views)
        let remove = ViewEdit.delete(try XCTUnwrap(moved.first))
        XCTAssertEqual(try remove.applying(to: moved).map(\.name), ["One", "projects"])
        try await fixture.run(.savedView(remove))
        _ = try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(base.path), Data(source.utf8))
    }
}

private extension BaseViewTests {
    // Exact desktop inputs from src-tauri/src/vault/base_fixtures at 906f1c808.
    static let samples = [
        "after": """
        filters: 'due > date("2025-06-01")'
        views:
          - type: table
            name: Table

        """,
        "and": """
        filters:
          and:
            - file.hasTag("project")
            - 'status == "active"'
        views:
          - type: table
            name: Table

        """,
        "before": """
        filters: 'due < date("2025-06-01")'
        views:
          - type: table
            name: Table

        """,
        "contains": """
        filters: 'status.contains("act")'
        views:
          - type: table
            name: Table

        """,
        "equals": """
        filters: 'status == "active"'
        views:
          - type: table
            name: Table

        """,
        "has-property": """
        filters: 'file.hasProperty("due")'
        views:
          - type: table
            name: Table

        """,
        "has-tag": """
        filters:
          and:
            - file.hasTag("writing", "#active")
        views:
          - type: table
            name: Table

        """,
        "is-empty": """
        filters: 'due.isEmpty()'
        views:
          - type: table
            name: Table

        """,
        "logical-and": """
        filters: 'file.hasTag("project") && status != "done"'
        views:
          - type: table
            name: Table

        """,
        "logical-or": """
        filters: 'status == "done" || (file.hasTag("writing") && !due.isEmpty())'
        views:
          - type: table
            name: Table

        """,
        "negation": """
        filters: '!file.hasTag("project")'
        views:
          - type: table
            name: Table

        """,
        "not-equals": """
        filters: 'note.status != "active"'
        views:
          - type: table
            name: Table

        """,
        "not": """
        filters:
          not:
            - file.hasTag("project")
            - 'status == "active"'
        views:
          - type: table
            name: Table

        """,
        "or": """
        filters:
          or:
            - file.hasTag("writing")
            - 'status == "done"'
        views:
          - type: table
            name: Table

        """,
        "projects": """
        filters:
          and:
            - file.hasTag("project")
        views:
          - type: table
            name: Table
            order:
              - file.name
              - note.status
              - due
            sort:
              - property: file.mtime
                direction: DESC

        """,
        "tolaria-keys": """
        filters:
          and:
            - file.hasTag("project")
        views:
          - type: cards
            name: Board
            sort:
              - property: note.priority
                direction: ASC
            tolaria:
              icon: rocket
              color: blue
              order: 2
              presentation:
                type: kanban
                groupBy: status
                collapsedColumns:
                  - done

        """,
        "unsupported-filter": """
        filters:
          and:
            - file.hasTag("project")
            - 'file.inFolder("Projects")'
        views:
          - type: table
            name: Table

        """,
        "unsupported-formula": """
        formulas:
          days_left: '(due - today()).days'
        filters:
          and:
            - file.hasTag("project")
            - 'formula.days_left > 3'
        views:
          - type: table
            name: Table

        """,
        "view-filters": """
        filters:
          and:
            - file.hasTag("project")
        views:
          - type: table
            name: Open projects
            filters:
              and:
                - 'status != "done"'

        """
    ]
}
