import XCTest
@testable import TolariaCore

final class DefinitionPreviewTests: XCTestCase {
    func testNestedRulesPreviewTheWholeViewWithoutRequiringAName() throws {
        let type = RuleNode.rule(ViewRule(field: "type", value: "Project"))
        let active = RuleNode.rule(ViewRule(field: "status", value: "Active"))
        let paused = RuleNode.rule(ViewRule(field: "status", value: "Paused"))
        var draft = ViewDraft(filters: RuleGroup(children: [
            type, .group(RuleGroup(any: true, children: [active, paused]))
        ]))
        let notes = [note(5, status: "Active", archived: true), note(4, type: "Note", status: "Active"),
                     note(3, status: "Done"), note(2, status: "Paused"), note(1, status: "Active")]
        let preview = try XCTUnwrap(SavedViewSample(draft, notes: notes))
        XCTAssertEqual(preview.count, 2)
        XCTAssertEqual(preview.notes.map(\.path), ["2.md", "1.md"])
        draft.filters.children[1] = .group(RuleGroup(any: false, children: [active, paused]))
        let none = try XCTUnwrap(SavedViewSample(draft, notes: notes))
        XCTAssertTrue(none.notes.isEmpty)
        XCTAssertEqual(none.count, 0)
        draft.filters.children.append(.rule(ViewRule()))
        XCTAssertNil(try SavedViewSample(draft, notes: notes))
    }

    func testOnlyThreeNotesAreRetainedAcrossSorts() throws {
        let library = Library(notes: (1...156).map { note($0) })
        for sort in ["modified:desc", "modified:asc", "property:rank:asc", "title:desc", "status:asc"] {
            let view = try SavedView(path: "views/example.yml", source: "name: Example\nsort: \(sort)\n")
            let preview = try XCTUnwrap(SavedViewSample(view.draft, notes: library.notes))
            XCTAssertEqual(preview.count, 156)
            XCTAssertEqual(preview.notes.map(\.path), view.rows(in: library).prefix(3).map(\.path), sort)
        }
    }

    func testMixedNumericAndTextTitlesFollowTheWholeSavedSort() throws {
        let names = Array(repeating: "2", count: 3) + Array(repeating: "1e3", count: 61) + ["1z"]
        let notes = names.enumerated().map { index, name in
            Note(path: "\(index).md", source: "# " + name, modified: Date(timeIntervalSince1970: Double(65 - index)))
        }
        let library = Library(notes: notes)
        let view = try SavedView(path: "views/example.yml", source: "name: Example\nsort: title:asc\n")
        let preview = try XCTUnwrap(SavedViewSample(view.draft, notes: library.notes))
        XCTAssertEqual(preview.notes.map(\.path), view.rows(in: library).prefix(3).map(\.path))
    }

    func testUnsavedLabelUpdatesTypeMembershipWithoutWritingTheDefinition() throws {
        let project = try TypeDefinition.create(name: "Project", notes: [], now: .distantPast)
        let original = try project.setting(.label, to: "Work", now: .distantPast)
        let library = Library(notes: [original.note, note(1, type: "Work"), note(2, type: "Project"),
                                      note(3, type: "Initiatives", archived: true)])
        var draft = TypeDraft(name: "Project", definition: original)
        XCTAssertEqual(try TypeDraftSample.count(draft, in: library, definitions: [original]), 2)
        draft.label = "Initiatives"
        XCTAssertEqual(try TypeDraftSample.count(draft, in: library, definitions: [original]), 1)
        draft.name = "Goal"
        XCTAssertEqual(try TypeDraftSample.count(draft, in: library, definitions: [original]), 2)
        XCTAssertEqual(library[original.note.path]?.source, original.note.source)
    }

    func testTypeSampleFollowsRenameAndKeepsStatusAndRelationshipsVisible() {
        var draft = TypeDraft(name: "Project")
        draft.label = "Projects"
        draft.name = "Person"
        draft.template = "# My heading\n\n## Notes"
        draft.fields = (1...6).map { TypeField(key: "key\($0)", value: "Value") }
        draft.fields.append(TypeField(key: "status", value: "Active"))
        draft.fields.append(TypeField(key: "belongs_to", links: ["[[Team]]"]))
        let sample = TypeDraftSample(draft)
        XCTAssertEqual(sample.label, "People")
        XCTAssertEqual(sample.template, draft.template)
        XCTAssertEqual(sample.fields.first?.value, "Active")
        XCTAssertEqual(sample.fields.last?.links, ["[[Team]]"])
        XCTAssertEqual(sample.fields.count, 4)
        XCTAssertEqual(sample.additional, 4)
        draft.label = "Collaborators"
        XCTAssertEqual(TypeDraftSample(draft).label, "Collaborators")
        XCTAssertEqual(draft.fields.count, 8)
    }

    private func note(_ id: Int, type: String = "Project", status: String = "Active", archived: Bool = false) -> Note {
        let fields = "type: \(type)\nstatus: \(status)\nrank: \(id)\n_archived: \(archived)"
        return Note(path: "\(id).md", source: "---\n\(fields)\n---\n# Note \(id)",
                    modified: Date(timeIntervalSince1970: Double(id)))
    }
}
