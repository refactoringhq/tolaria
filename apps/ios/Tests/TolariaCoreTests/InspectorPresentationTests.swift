import XCTest
@testable import TolariaCore

final class InspectorPresentationTests: XCTestCase {
    func testOpeningPropertiesLeavesMarkdownAndHeadingOnlyTitleAlone() {
        let original = "# Untouched\r\n\r\nBody\r\n"
        let note = Note(path: "Plan.md", source: original, modified: .distantPast)
        let schema = InspectorSchema(note: note, catalog: TypeCollection(notes: [note]))
        XCTAssertEqual(schema.properties.map(\.key), ["status", "title", "date", "url", "tags"])
        XCTAssertEqual(schema.relationships.map(\.key), ["belongs_to", "related_to", "has"])
        XCTAssertTrue(InspectorSnapshot(note: note).fields.isEmpty)
        XCTAssertEqual(Array(note.source.utf8), Array(original.utf8))
    }

    func testExistingFieldsAndRelationshipAliasesReserveTheirDefaultSlots() {
        let original = """
        ---
        Title: "Heading in metadata"
        TAGS: [one, two]
        date: "2026-12-29"
        belongsTo: "[[Team]]"
        related-to: ["[[Plan]]"]
        ---
        # Body
        """
        let note = Note(path: "Brief.md", source: original, modified: .distantPast)
        let schema = InspectorSchema(note: note, catalog: TypeCollection(notes: [note]))
        let snapshot = InspectorSnapshot(note: note)
        XCTAssertEqual(schema.properties.map(\.key), ["status", "url"])
        XCTAssertEqual(schema.relationships.map(\.key), ["has"])
        XCTAssertEqual(snapshot.fields.map(\.key), ["Title", "TAGS", "date"])
        XCTAssertEqual(snapshot.relationships.map(\.key), ["belongsTo", "related-to"])
        let rows = schema.propertyRows(in: snapshot)
        XCTAssertEqual(rows.map(\.key), ["Title", "date", "url", "TAGS"])
        XCTAssertEqual(rows.map { $0.value?.key }, ["Title", "date", nil, "TAGS"])
        XCTAssertEqual(schema.relationshipRows(in: snapshot).map(\.key), ["belongsTo", "related-to", "has"])
        XCTAssertEqual(note.source, original)
    }

    func testRelationshipEditorNeverOffersOrWritesAnAlternateSpellingOfAnExistingGroup() throws {
        let original = "---\nbelongsTo: \"[[Team]]\"\nrelated-to: ['[[Plan]]']\n---\n# Brief\n"
        let source = Note(path: "Brief.md", source: original, modified: .distantPast)
        let target = Note(path: "New.md", source: "# New", modified: .distantPast)
        let links = NeighborhoodLinks(library: Library(notes: [source, target]), workspaceAlias: nil)
        let editor = RelationshipEditor(source: source, links: links)
        XCTAssertEqual(editor.suggestions, ["belongsTo", "related-to", "has"])
        for alias in ["belongs_to", "Belongs To", "belongs-to", "relatedTo", "related_to"] {
            XCTAssertFalse(editor.snapshot.canAdd(alias), alias)
            XCTAssertFalse(editor.snapshot.canAddRelationship(alias), alias)
            XCTAssertThrowsError(try editor.adding(target, for: alias), alias)
        }
        let value = try editor.adding(target, for: "belongsTo")
        let edited = try source.setting("belongsTo", to: value, kind: .list)
        let reopened = Note(path: source.path, source: edited, modified: source.modified)
        XCTAssertEqual(reopened.property("belongsTo")?.items, ["[[Team]]", "[[New]]"])
        XCTAssertNil(reopened.property("belongs_to"))
        XCTAssertTrue(edited.contains("related-to: ['[[Plan]]']"))
        XCTAssertEqual(Array(source.source.utf8), Array(original.utf8))
    }

    func testEmptyRelationshipArraysOfferAddInTheOriginalSpellingWithoutClaimingOtherLists() throws {
        let original = "---\nbelongs_to: []\nrelatedTo: []\nhas: []\ntags: []\nlabels: []\n---\n# Empty\n"
        let note = Note(path: "Brief.md", source: original, modified: .distantPast)
        let snapshot = InspectorSnapshot(note: note)
        let schema = InspectorSchema(note: note, catalog: TypeCollection(notes: [note]), snapshot: snapshot)
        XCTAssertEqual(snapshot.fields.map(\.key), ["tags", "labels"])
        XCTAssertEqual(schema.relationshipRows(in: snapshot).map(\.key), ["belongs_to", "relatedTo", "has"])
        for key in ["belongs_to", "relatedTo", "has"] {
            XCTAssertTrue(try XCTUnwrap(snapshot.group(for: key)).links.isEmpty)
            XCTAssertTrue(snapshot.canAddRelationship(key))
        }
        let value = try snapshot.adding("Team", for: "belongs_to")
        let edited = try note.setting("belongs_to", to: value, kind: .list)
        let reopened = Note(path: note.path, source: edited, modified: note.modified)
        XCTAssertEqual(reopened.property("belongs_to")?.items, ["[[Team]]"])
        XCTAssertTrue(edited.contains("relatedTo: []\nhas: []\ntags: []\nlabels: []"))
        XCTAssertEqual(Array(note.source.utf8), Array(original.utf8))
    }
}
