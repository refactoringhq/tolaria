import XCTest
@testable import TolariaCore

final class QuickOpenFacetTests: XCTestCase {
    func testRelationshipFilteringSeesBothDirectionsOutsideTheCurrentScope() throws {
        let parent = note("Plans/Team", "aliases: [Crew]")
        let child = note("Work/Next", "belongsTo: '[[Crew|Our team]]'")
        let peer = note("Peer", "owner: '[[Lab/Plans/Team]]'")
        let orphan = note("Other", "belongs_to: '[[Missing]]'", body: "[[Plans/Team]]")
        let source = Library(notes: [parent, child, peer, orphan])
        XCTAssertEqual(try paths(source, [.relationship(.linked)]), [parent.path, child.path, peer.path])
        XCTAssertEqual(try paths(source, [.relationship(.unlinked)]), [orphan.path])
        XCTAssertEqual(try paths(source, [.relationship(.parent)]), [child.path])
        XCTAssertEqual(try paths(source, [.relationship(.linked)], within: [parent.path]), [parent.path])
        XCTAssertTrue(try paths(source, [.relationship(.parent)], within: [parent.path]).isEmpty)
    }

    func testArchiveCanBeNarrowedByAnActiveParentWithoutExposingIt() throws {
        let parent = note("Project")
        let past = note("Archived", "_archived: true\nbelongs_to: '[[Project]]'")
        let empty = note("Empty", "_archived: true\nbelongs_to: []")
        let source = Library(notes: [parent, past, empty])
        XCTAssertEqual(try paths(source, [.relationship(.parent)], archived: true), [past.path])
        XCTAssertEqual(try paths(source, [.relationship(.unlinked)], archived: true), [empty.path])
        XCTAssertEqual(try paths(source, [.relationship(.linked)]), [parent.path])
    }

    func testAmbiguityPrivateKeysSelfLinksAndMalformedHeadersCannotEstablishRelationships() throws {
        let first = note("West/Team")
        let second = note("East/Team")
        let other = note("Other", "belongs_to: '[[Team]]'\n_secret: '[[East/Team]]'\nref: '[[Other]]'")
        let malformed = other.revised(source: "---\nbelongs_to: '[[West/Team]]'\n", modified: .now)
        for item in [other, malformed] {
            let source = Library(notes: [first, second, item])
            XCTAssertTrue(try paths(source, [.relationship(.linked)]).isEmpty)
            XCTAssertTrue(try paths(source, [.relationship(.parent)]).isEmpty)
        }
    }

    func testIncludesDistinguishesRenderedTasksImagesAndLinksFromExamples() throws {
        let example = note("Sample", body: "~~~\n- [ ] Example\n![Fake](x.png)\n[[Task]]\n~~~")
        let checked = note("Task", body: "- [x] [Details](next.md)")
        let images = note("Photo", body: "![Portrait](images/one.jpg)\n- [ ] Review")
        let plain = note("Body", body: "See [[Task]] and `![Fake](x.png)`")
        let metadata = note("Properties", "related_to: '[[Photo]]'")
        let source = Library(notes: [example, checked, images, plain, metadata])
        XCTAssertEqual(try paths(source, [.content(.tasks)]), [checked.path, images.path])
        XCTAssertEqual(try paths(source, [.content(.images)]), [images.path])
        XCTAssertEqual(try paths(source, [.content(.links)]), [checked.path, plain.path, metadata.path])
        XCTAssertEqual(try paths(source, [.content(.tasks), .content(.images)]), [images.path])
        XCTAssertEqual(try paths(source, [.relationship(.unlinked), .content(.links)]), [checked.path, plain.path])
    }

    func testExplicitPropertyValueMatchesOneScalarOrListItemAndDoesNotBroadenFullTextSearch() throws {
        let fields = "tags: [Rain, Café]\npriority: High\ncode: JuniperQuartz\n_internal: x\nobject: {x: 4}"
        let item = note("First", fields)
        let other = note("Second", "priority: Low\ntags: [Rain]")
        let source = Library(notes: [item, other])
        let tag = try XCTUnwrap(QuickOpenProperty(" Tags ", value: "Cafe"))
        let high = try XCTUnwrap(QuickOpenProperty("priority", value: "ig", contains: true))
        let code = try XCTUnwrap(QuickOpenProperty("code", value: "juniperquartz"))
        XCTAssertEqual(try paths(source, [.property(tag), .property(high)]), [item.path])
        XCTAssertEqual(try paths(source, [.property(code)]), [item.path])
        let query = QuickFindRequest(text: "JuniperQuartz", revision: UUID(), archived: false, paths: nil)
        XCTAssertTrue(try query.indexed(in: source).includingBodies(in: source).matches.isEmpty)
        XCTAssertNil(QuickOpenProperty("_internal", value: "x"))
        XCTAssertNil(QuickOpenProperty("favorite", value: "1"))
        XCTAssertNil(QuickOpenProperty("  ", value: "x"))
        let nested = try XCTUnwrap(QuickOpenProperty("object", value: "4"))
        XCTAssertTrue(try paths(source, [.property(nested)]).isEmpty)
    }

    func testChangingSingleChoiceKeepsOtherFiltersAndLastSelectionCanBeRemoved() throws {
        let field = try XCTUnwrap(QuickOpenProperty("status", value: "Active"))
        let changed = try XCTUnwrap(QuickOpenProperty("Status", value: "Done"))
        var choices: [QuickOpenToken] = [.quick(.type("Note")), .quick(.folder("A")), .quick(.favorite),
                                         .property(field), .relationship(.unlinked)]
        choices.toggle(.quick(.type("Project")))
        choices.toggle(.quick(.folder("B")))
        choices.toggle(.relationship(.parent))
        choices.toggle(.property(changed))
        XCTAssertEqual(choices, [.quick(.favorite), .quick(.type("Project")), .quick(.folder("B")),
                                 .relationship(.parent), .property(changed)])
        choices.toggle(.property(changed))
        XCTAssertEqual(choices.last, .relationship(.parent))
    }

    func testCancelledProjectionCannotPublishPartialResults() async throws {
        let source = Library(notes: [note("Work")])
        let request = QuickOpenScan(tokens: [.relationship(.unlinked)], revision: UUID(), archived: false,
                                    alias: nil, within: nil)
        let task = Task {
            withUnsafeCurrentTask { $0?.cancel() }
            return try request.matching(in: source)
        }
        do {
            _ = try await task.value
            XCTFail("Cancelled scan returned paths")
        } catch is CancellationError {}
    }

    func testReturnWhileFilteringCannotOpenAnotherQueryScopeOrRevision() {
        let revision = UUID()
        let selection = QuickOpenScan(tokens: [.content(.images)], revision: revision, archived: false,
                                      alias: "Lab", within: ["One.md"])
        let queued = QuickOpenReturn(text: "Photo", scan: selection, cursor: 1)
        XCTAssertTrue(queued.matches("Photo", during: selection))
        XCTAssertFalse(queued.matches("Other", during: selection))
        let alternatives = [
            QuickOpenScan(tokens: selection.tokens, revision: revision, archived: true,
                          alias: "Lab", within: ["One.md"]),
            QuickOpenScan(tokens: selection.tokens, revision: revision, archived: false, alias: "Lab", within: nil),
            QuickOpenScan(tokens: selection.tokens, revision: UUID(), archived: false,
                          alias: "Lab", within: ["One.md"]),
            QuickOpenScan(tokens: [.content(.links)], revision: revision, archived: false, alias: "Lab", within: nil)
        ]
        XCTAssertFalse(alternatives.contains { queued.matches("Photo", during: $0) })
    }

    private func paths(_ library: Library, _ tokens: [QuickOpenToken], within: Set<String>? = nil,
                       archived: Bool = false) throws -> Set<String> {
        let scan = QuickOpenScan(tokens: tokens, revision: UUID(), archived: archived, alias: "Lab", within: within)
        return try scan.matching(in: library)
    }

    private func note(_ name: String, _ fields: String = "", body: String = "") -> Note {
        Note(path: name + ".md", source: "---\n" + fields + "\n---\n# " + name + "\n" + body, modified: .distantPast)
    }
}
