import XCTest
@testable import TolariaCore

final class TypeDraftTests: XCTestCase {
    let source = """
    ---
    type: Type
    icon: book
    color: '#bada55'
    _order: 9
    _sidebar_label: Procedures
    _sort: title:asc
    template: |
      ## Steps
      - [ ] Start
    Priority: High
    has: Milestone
    Mentored by: ['[[People/Jo]]', '[[People/Jim]]']
    future: {extra: true} # untouched
    ---

    # Procedure

    Keep this description.
    """

    func testLoadSaveNoOpAndVisibilityKeepAllOriginalBytes() throws {
        let definition = try fixture()
        var draft = TypeDraft(name: "Procedure", definition: definition)
        XCTAssertEqual(draft.template, "## Steps\n- [ ] Start\n")
        XCTAssertEqual(draft.fields.filter { $0.kind == .property }.map(\.key), ["Priority"])
        XCTAssertEqual(draft.fields.filter { $0.kind == .relationship }.map(\.key), ["has", "Mentored by"])
        XCTAssertEqual(draft.fields.first { $0.key == "has" }?.value, "Milestone")
        let same = try draft.edited(in: [definition.note], now: .distantFuture)
        XCTAssertEqual(Data(same.source.utf8), Data(source.utf8))
        draft.visible = false
        let hidden = try draft.edited(in: [definition.note], now: .distantFuture)
        XCTAssertEqual(hidden.source, source.replacingOccurrences(of: "\n---\n", with: "\nvisible: false\n---\n"))
        let reopened = try XCTUnwrap(TypeDefinition(hidden))
        XCTAssertFalse(reopened.visible)
        var show = TypeDraft(name: reopened.name, definition: reopened)
        show.visible = true
        XCTAssertEqual(try show.edited(in: [hidden], now: .distantFuture).source, source)
    }

    func testMetadataPropertiesAndRelationshipsCarryThroughCreation() throws {
        let definition = try fixture()
        var draft = TypeDraft(name: "Procedure", definition: definition)
        draft.label = "My guides"
        draft.icon = "rocket"
        draft.color = "#88ABEF"
        draft.sort = "property:Budget:desc"
        draft.display = ["Budget", "status", "Mentored by"]
        draft.template = "## New template\n  preserve indentation\n"
        try draft.upsert(TypeField(key: "Budget", value: "-18.5"))
        try draft.upsert(TypeField(key: "Published", value: "yes"))
        try draft.upsert(TypeField(key: "Audience", value: #""AI, UX", Authors"#))
        let relation = TypeField(key: "Mentored by", links: ["[[People/Jo]]", "[[Team/Sue]]", "[[team/sue]]"])
        try draft.upsert(relation, replacing: "Mentored by")
        let updated = try draft.edited(in: [definition.note], now: .distantFuture)
        let loaded = try XCTUnwrap(TypeDefinition(updated))
        XCTAssertEqual(loaded.label, "My guides")
        XCTAssertEqual(loaded.listPropertiesDisplay, draft.display)
        XCTAssertEqual(loaded.sort, draft.sort)
        XCTAssertEqual(loaded.icon, draft.icon)
        XCTAssertEqual(loaded.color, draft.color)
        XCTAssertTrue(updated.source.contains("future: {extra: true} # untouched"))
        XCTAssertTrue(updated.source.contains("Budget: -18.5"))
        XCTAssertTrue(updated.source.contains("Published: true"))
        let instance = try NoteFactory.make(title: "Hello", type: "Procedure", folder: nil,
                                            notes: [updated], now: .distantFuture)
        XCTAssertTrue(instance.body.hasSuffix(draft.template))
        XCTAssertEqual(instance.property("Mentored by")?.items, ["[[People/Jo]]", "[[Team/Sue]]"])
        XCTAssertEqual(instance.property("Audience")?.items, ["AI, UX", "Authors"])
        XCTAssertNil(instance.field("has"))
    }

    func testChangingOnlyColorDoesNotRenameALegacyLowercaseType() throws {
        let text = "---\ntype: Type\n---\n# person"
        let note = Note(path: "legacy.md", source: text, modified: .distantPast)
        var draft = TypeDraft(name: "person", definition: try XCTUnwrap(TypeDefinition(note)))
        draft.color = "purple"
        let result = try draft.edited(in: [note], now: .distantFuture)
        XCTAssertEqual(result.path, "legacy.md")
        XCTAssertEqual(result.title, "person")
    }

    func testRowsCanChangeKindAndRemoveIndividuallyWithoutLosingNeighbors() throws {
        let definition = try fixture()
        var draft = TypeDraft(name: "Procedure", definition: definition)
        try draft.upsert(TypeField(key: "Priority", value: "yes"), replacing: "Priority")
        try draft.upsert(TypeField(key: "belongs to", links: ["[[Projects/One]]"]))
        draft.fields.removeAll { $0.key == "Mentored by" }
        let edited = try draft.edited(in: [definition.note], now: .distantFuture)
        XCTAssertEqual(edited.field("Priority"), "true")
        XCTAssertEqual(edited.field("belongs_to"), "[[Projects/One]]")
        XCTAssertEqual(edited.field("has"), "Milestone")
        XCTAssertNil(edited.field("Mentored by"))
        XCTAssertThrowsError(try draft.upsert(TypeField(key: "PRIORITY", value: "low")))
        XCTAssertThrowsError(try draft.upsert(TypeField(key: "_favorite", value: "yes")))
        XCTAssertThrowsError(try draft.upsert(TypeField(key: "future", value: "risk")))
    }

    func testQuotedPlaceholderBecomesBooleanOrNumberAndRetainsInlineComment() throws {
        let text = "---\ntype: Type\nBudget: '' # EUR\nPublished: ''\n---\n# Guide"
        let note = Note(path: "guide.md", source: text, modified: .distantPast)
        var draft = TypeDraft(name: "Guide", definition: try XCTUnwrap(TypeDefinition(note)))
        try draft.upsert(TypeField(key: "Budget", value: "-7.5"), replacing: "Budget")
        try draft.upsert(TypeField(key: "Published", value: "yes"), replacing: "Published")
        let saved = try draft.edited(in: [note], now: .distantFuture)
        XCTAssertTrue(saved.source.contains("Budget: -7.5 # EUR"))
        XCTAssertTrue(saved.source.contains("Published: true"))
        let instance = try NoteFactory.make(title: "", type: "Guide", folder: nil, notes: [saved], now: .distantPast)
        XCTAssertTrue(instance.source.contains("Budget: -7.5"))
        XCTAssertTrue(instance.source.contains("Published: true"))
    }

    func testTemplateThatLooksLikeAListStaysLiteral() throws {
        var draft = TypeDraft(name: "Playbook")
        draft.template = "[draft]"
        let document = try draft.edited(in: [], now: .distantFuture)
        XCTAssertEqual(TypeDefinition(document)?.template, "[draft]")
        XCTAssertEqual(document.property("template")?.isList, false)
    }

    private func fixture() throws -> TypeDefinition {
        let note = Note(path: "procedure.md", source: source, modified: .distantPast)
        return try XCTUnwrap(TypeDefinition(note))
    }
}
