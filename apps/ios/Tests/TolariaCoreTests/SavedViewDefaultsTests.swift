import XCTest
@testable import TolariaCore

final class SavedViewDefaultsTests: XCTestCase {
    private let project = Note(path: "project.md", source: """
    ---
    type: Type
    status: Active
    template: |
      ## Next steps
    ---
    # Project
    """, modified: .distantPast)

    func testNestedAllUsesKnownTypeAndPreservesExplicitSelection() throws {
        let nested = "{all: [{field: ISA, op: equals, value: project}]}"
        let rules = "{all: [\(nested), {field: type, op: equals, value: Project}]}"
        let view = try savedView(rules)
        let library = Library(notes: [project])
        XCTAssertEqual(type(view, library), "Project")
        XCTAssertEqual(type(view, library, requested: "Person"), "Person")
        XCTAssertEqual(type(view, library, requested: "Note"), "Note")
        XCTAssertEqual(type(nil, library, fallback: "Event"), "Event")
    }

    func testNoGuessForAlternativeConflictingOrNonliteralRules() throws {
        let exact = "{field: type, op: equals, value: Project}"
        let other = "{field: isa, op: equals, value: Person}"
        let library = Library(notes: [project])
        let invalid = [
            "{any: [\(exact), \(other)]}",
            "{all: [\(exact), {any: [\(exact), \(other)]}]}",
            "{all: [\(exact), \(other)]}",
            "{all: [\(exact), {field: isa, op: not_equals, value: Project}]}",
            "{all: [{field: type, op: equals, value: Project, regex: true}]}",
            "{all: [{field: type, op: any_of, value: [Project]}]}",
            "{all: [{field: type, op: contains, value: Project}]}",
            "{all: [{field: type, op: not_equals, value: Project}]}",
            "{all: [{field: type, op: equals, value: '[[Project]]'}]}",
            "{all: [{field: folder, op: equals, value: Project}]}",
            "{all: [{field: path, op: equals, value: Project}]}",
            "{all: [\(other)]}"
        ]
        for rules in invalid {
            XCTAssertEqual(try type(savedView(rules), library), "Note", rules)
        }
    }

    func testExistingImplicitTypeIsUsableButDuplicateDefinitionsAndAliasesAreNot() throws {
        let view = try savedView("{all: [{field: type, op: equals, value: Project}]}")
        let implicitType = Note(path: "first.md", source: "---\ntype: Project\n---\n# First", modified: .distantPast)
        XCTAssertEqual(type(view, Library(notes: [implicitType])), "Project")
        let duplicate = Note(path: "other.md", source: project.source, modified: .distantPast)
        XCTAssertEqual(type(view, Library(notes: [project, duplicate])), "Note")
        let alias = Note(path: "project.md", source: "---\ntype: Type\n---\n# Event", modified: .distantPast)
        XCTAssertEqual(type(view, Library(notes: [implicitType, alias])), "Note")
        let definition = try savedView("{all: [{field: type, op: equals, value: Type}]}")
        XCTAssertEqual(type(definition, Library(notes: [project])), "Note")
    }

    func testUnexpectedPathsAndLabelsCannotIntroduceTypesThroughLegacyMetadata() throws {
        let projectType = try XCTUnwrap(TypeDefinition(project)).setting(.label, to: "Work", now: .distantPast)
        for value in ["Work", "Types/Project", "Project#Details"] {
            let view = try savedView("{all: [{field: type, op: equals, value: '\(value)'}]}")
            let note = Note(path: "old.md", source: "---\ntype: '\(value)'\n---\n# Old", modified: .distantPast)
            XCTAssertEqual(type(view, Library(notes: [projectType.note, note])), "Note", value)
        }
    }

    func testMetadataConstraintsDoNotMoveTheNewNoteOrOverrideTheTemplate() throws {
        let fields = "{field: folder, op: equals, value: Work}, {field: status, op: equals, value: Pending}"
        let view = try savedView("{all: [{field: type, op: equals, value: Project}, \(fields)]}")
        let library = Library(notes: [project])
        let draft = try NoteFactory.make(title: "Launch", type: type(view, library), folder: nil,
                                         notes: library.notes, now: .distantPast)
        XCTAssertEqual(draft.path, "launch.md")
        XCTAssertEqual(draft.status, "Active")
        XCTAssertNil(draft.property("folder"))
    }

    func testRoundTripUsesTheNormalTemplateAndLeavesDefinitionsUntouched() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let view = try savedView("{all: [{field: isa, op: equals, value: Project}]}")
        try fixture.save(project.path, project.source)
        try fixture.save(view.path, view.source)
        let library = Library(notes: [project])
        let now = Date(timeIntervalSince1970: 1_767_312_000)
        let inferred = try NoteFactory.make(title: "", type: type(view, library), folder: nil,
                                            notes: library.notes, now: now)
        let explicit = try NoteFactory.make(title: "", type: "Project", folder: nil, notes: library.notes, now: now)
        _ = try await fixture.operations.create([inferred])
        let bytes = try fixture.bytes(inferred.path)
        XCTAssertEqual(bytes, Data(explicit.source.utf8))
        let source = try XCTUnwrap(String(data: bytes, encoding: .utf8))
        let reopened = Note(path: inferred.path, source: source, modified: now)
        XCTAssertEqual(reopened.status, "Active")
        XCTAssertTrue(reopened.source.contains("## Next steps"))
        XCTAssertEqual(view.rows(in: Library(notes: [reopened])).map(\.path), [inferred.path])
        XCTAssertEqual(try fixture.bytes(project.path), Data(project.source.utf8))
        XCTAssertEqual(try fixture.bytes(view.path), Data(view.source.utf8))
    }

    private func savedView(_ rules: String) throws -> SavedView {
        try SavedView(path: "views/example.yml", source: "name: Example\nfilters: " + rules)
    }

    private func type(_ view: SavedView?, _ library: Library, requested: String? = nil,
                      fallback: String = "Note") -> String {
        SavedViewDefaults.creationType(requested: requested, view: view, library: library,
                                       catalog: TypeCollection(notes: library.notes), fallback: fallback)
    }
}
