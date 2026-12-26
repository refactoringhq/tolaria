import XCTest
@testable import TolariaCore

final class RelationshipLookupTests: XCTestCase {
    private let gapped = #"Reports To: ["[[missing|unknown]]", "", "[[Lab/Team/jules.md#Bio|Jules]]", "  "]"#

    func testWrappedWorkspaceAndLegacySuffixReferenceResolvesOnlyUniquePaths() {
        let target = note("A/Team/jules.md", "title: Jules")
        let reference = "[[Lab/Team/jules.md#Bio|Jules]]"
        let one = NeighborhoodLinks(library: Library(notes: [target]), workspaceAlias: "Lab")
        XCTAssertEqual(one.resolve(reference), target)
        let other = note("B/Team/jules.md", "title: Julie")
        let both = NeighborhoodLinks(library: Library(notes: [target, other]), workspaceAlias: "Lab")
        XCTAssertNil(both.resolve(reference))
        XCTAssertEqual(both.resolve("[[lab/A/Team/jules#Bio|J.]]"), target)
        XCTAssertNil(both.resolve("[[Other/Team/jules]]"))
    }

    func testGapsDoNotHideLinksOrShiftRemovalOntoTheWrongReference() throws {
        let source = note("status.md", gapped)
        let group = try XCTUnwrap(InspectorSnapshot(note: source).group(for: "reports_to"))
        XCTAssertEqual(group.links.map(\.display), ["unknown", "Jules"])
        let value = try group.removing(1)
        let edited = note("status.md", try source.setting(group.key, to: value), header: false)
        XCTAssertEqual(edited.property("reports_to")?.items, ["[[missing|unknown]]", "", "  "])
        let last = try XCTUnwrap(InspectorSnapshot(note: edited).group(for: "reports_to"))
        XCTAssertNil(try last.removing(0))
        XCTAssertThrowsError(try group.removing(2))
    }

    func testInverseReferencesVisibleAcrossGapsAndRefreshWhenRemoved() throws {
        let source = note("status.md", gapped)
        let target = note("A/Team/jules.md", "title: Jules")
        var library = Library(notes: [source, target])
        XCTAssertEqual(library.neighborhood(for: target, workspaceAlias: "Lab").references.flatMap(\.notes), [source])
        let group = try XCTUnwrap(InspectorSnapshot(note: source).group(for: "Reports To"))
        let content = try source.setting(group.key, to: group.removing(1))
        let edited = note(source.path, content, header: false)
        library = Library(notes: [edited, target])
        XCTAssertTrue(library.neighborhood(for: target, workspaceAlias: "Lab").references.isEmpty)
    }

    func testMixedValuesAndNestedFieldsRemainProtected() {
        let snapshot = InspectorSnapshot(note: note("a.md", "mixed: [plain, '[[link]]']\nobject: {k: v}"))
        XCTAssertFalse(snapshot.canAddRelationship("mixed"))
        XCTAssertFalse(snapshot.canAddRelationship("object"))
    }

    private func note(_ path: String, _ text: String, header: Bool = true) -> Note {
        Note(path: path, source: header ? "---\n\(text)\n---\n" : text, modified: .distantPast)
    }
}
