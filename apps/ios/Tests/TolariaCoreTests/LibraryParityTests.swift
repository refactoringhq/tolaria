import XCTest
@testable import TolariaCore

final class LibraryParityTests: XCTestCase {
    private func note(_ path: String, _ yaml: String, _ title: String, body: String = "") -> Note {
        Note(path: path, source: "---\n\(yaml)\n---\n# \(title)\n\(body)", modified: .distantPast)
    }

    func testArchivedMatchesNeverConsumeQuickOpenSlotsOrBreakLinks() {
        let archived = (1...20).map { note("\($0).md", "_archived: true", "Space") }
        let current = note("current.md", "type: Project", "Space Travel")
        let library = Library(notes: archived + [current])
        XCTAssertEqual(library.quickOpen("space"), [current])
        XCTAssertEqual(library.resolve("1.md"), archived[0])
    }

    func testQuickOpenOrdersTitleAndAliasPrefixesThenFuzzyAndContext() {
        let title = note("z.md", "", "Space age")
        let alias = note("b.md", "aliases: [Space bar]", "Keys")
        let fuzzy = note("c.md", "", "Special Place")
        let tag = note("d.md", "tags: [Space]", "Travel")
        let body = note("a.md", "", "Science", body: "Space")
        let library = Library(notes: [body, tag, fuzzy, alias, title])
        XCTAssertEqual(library.quickOpen("space"), [title, alias, fuzzy, tag, body])
    }

    func testQuickOpenHandlesSlugQueryAndFilenameExtensionWithoutChangingTitleOrder() {
        let title = note("road.md", "", "Road map")
        let alias = note("road-map.md", "aliases: [Road map]", "Plan")
        let library = Library(notes: [alias, title])
        XCTAssertEqual(library.quickOpen("road-map.md"), [title, alias])
    }
}

extension LibraryParityTests {
    func testScopedFilterFollowsVisibleChipTextIncludingNeighborhood() throws {
        let source = note("A.md", "has: ['[[B]]']", "Source")
        let linked = note("B.md", "Site: example.org/private", "Plan")
        let library = Library(notes: [source, linked])
        let prefs = try VaultListPreferences(source: #"{"propertyDisplayModes":{"Site":"url"}}"#)
        let filter = CollectionFilter("private", preferences: prefs)
        XCTAssertFalse(filter.matches(linked, library: library, display: ["Site"]))
        XCTAssertTrue(CollectionFilter("private").matches(linked, library: library, display: ["Site"]))
        let board = library.neighborhood(for: source)
        XCTAssertEqual(board.filtered(by: "private", preferences: prefs) { _ in ["Site"] }.notes, [source])
        XCTAssertEqual(board.filtered(by: "example.org", preferences: prefs) { _ in ["Site"] }.notes, [source, linked])
    }

    func testScopedCountsRespectCanonicalTypesAndNestedFolderBoundaries() {
        let type = note("Project.md", "type: Type", "Project")
        let active = note("Work/A.md", "type: Projects", "Active")
        let archived = note("Work/Part/B.md", "type: Project\n_archived: true", "Done")
        let other = note("Work 2/C.md", "type: Person", "Other")
        let library = Library(notes: [type, active, archived, other])
        let expected = ScopeCounts(open: 1, archived: 1)
        XCTAssertEqual(library.scopeCounts(.type("Project")), expected)
        XCTAssertEqual(library.scopeCounts(.folder("Work")), expected)
    }

    func testInspectorShowsMissingSchemaKeysOnlyAndDistinguishesRelationship() {
        let type = note("Project.md", """
        type: Type
        Milestone: ""
        Effort: 3
        belongs_to: Project
        _icon: box
        """, "Project")
        let active = note("A.md", "type: Projects\neffort: 0", "Active")
        let schema = InspectorSchema(note: active, catalog: TypeCollection(notes: [active, type]))
        XCTAssertEqual(schema.properties.map(\.key), ["Milestone", "status", "title", "date", "url", "tags"])
        XCTAssertEqual(schema.relationships.map(\.key), ["belongs_to", "related_to", "has"])
        XCTAssertNil(schema.missingType)
        XCTAssertFalse(schema.canInitialize)
    }

    func testStandardSuggestionsFollowTypeFieldsWithoutDuplicatingAliasesOrMetadata() {
        let type = note("Brief.md", """
        type: Type
        Editor: ""
        URL: ""
        has-part: Chapter
        Related To: Work
        """, "Brief")
        let current = note("Plan.md", """
        type: Brief
        URL: "https://example.invalid"
        Belongs to: "[[Team]]"
        _icon: star
        """, "Planning")
        let schema = InspectorSchema(note: current, catalog: TypeCollection(notes: [current, type]))
        XCTAssertEqual(schema.properties.map(\.key), ["Editor", "status", "title", "date", "tags"])
        XCTAssertEqual(schema.relationships.map(\.key), ["has-part", "Related To", "has"])
        XCTAssertEqual(schema.properties.filter(schema.isTypeField).map(\.key), ["Editor"])
        XCTAssertEqual(schema.relationships.filter(schema.isTypeField).map(\.key), ["has-part", "Related To"])
        XCTAssertEqual(current.property("_icon")?.text, "star")
    }

    func testHyphenatedRelationshipKeysAndNestedValuesReserveTheSameSlot() {
        let note = note("Plan.md", """
        type: Note
        belongs-to: "[[Team]]"
        related-to:
          group: Planning
        """, "Planning")
        let schema = InspectorSchema(note: note, catalog: TypeCollection(notes: [note]))
        XCTAssertEqual(schema.relationships.map(\.key), ["has"])
        let legacy = self.note("Old.md", "type: Note\nrelatedTo: \"[[Trip]]\"\nbelongsTo: []", "Trip")
        let older = InspectorSchema(note: legacy, catalog: TypeCollection(notes: [legacy]))
        XCTAssertEqual(older.relationships.map(\.key), ["has"])
    }

    func testSuggestionsStillWorkWithoutADefinitionAndSkipInvalidSource() {
        let simple = note("Plain.md", "type: Note", "Field notes")
        let suggested = InspectorSchema(note: simple, catalog: TypeCollection(notes: [simple]))
        XCTAssertEqual(suggested.properties.map(\.key), ["status", "title", "date", "url", "tags"])
        XCTAssertEqual(suggested.relationships.map(\.key), ["belongs_to", "related_to", "has"])
        let broken = Note(path: "b.md", source: "---\ntype: value\n", modified: .distantPast)
        let invalid = InspectorSchema(note: broken, catalog: TypeCollection(notes: [broken]))
        XCTAssertTrue(invalid.properties.isEmpty)
        XCTAssertTrue(invalid.relationships.isEmpty)
    }

    func testInitializationAndMissingTypeAreExplicitAndProtectMalformedSource() throws {
        let fresh = Note(path: "a.md", source: "# Body\r\n", modified: .distantPast)
        let schema = InspectorSchema(note: fresh, catalog: TypeCollection(notes: [fresh]))
        XCTAssertTrue(schema.canInitialize)
        let initialized = try fresh.setting("type", to: fresh.type)
        XCTAssertEqual(initialized, "---\r\ntype: \"Note\"\r\n---\r\n# Body\r\n")
        let custom = note("x.md", "type: Equipment", "Machine")
        let missing = InspectorSchema(note: custom, catalog: TypeCollection(notes: [custom]))
        XCTAssertEqual(missing.missingType, "Equipment")
        let broken = Note(path: "b.md", source: "---\ntype: value\n", modified: .distantPast)
        let invalid = InspectorSchema(note: broken, catalog: TypeCollection(notes: [broken]))
        XCTAssertFalse(invalid.canInitialize)
        XCTAssertNil(invalid.missingType)
    }
}
