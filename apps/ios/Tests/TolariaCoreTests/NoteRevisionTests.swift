import XCTest
@testable import TolariaCore

final class NoteRevisionTests: XCTestCase {
    let source = """
    ---
    title: Design
    type: Article
    _archived: true
    _organized: true
    _favorite: true
    tags: [work, travel]
    status: Review
    aliases: [Brief]
    Owners: "[[Team/Jo]]"
    ---

    Initial [[Team]].
    """

    func testInvalidRevisionKeepsOnlyLastValidMetadataAndUsesFreshBody() throws {
        let before = Note(path: "A.md", source: source, modified: .distantPast)
        let raw = "---\r\ntype: [\r\n---\r\nChanged [[Other]]"
        let after = before.revised(source: raw, modified: .distantFuture)
        XCTAssertTrue(after.invalidFrontmatter)
        XCTAssertEqual(after.source, raw)
        XCTAssertEqual(after.modified, .distantFuture)
        XCTAssertEqual(after.title, "Design")
        XCTAssertEqual(after.type, "Article")
        XCTAssertTrue(after.archived && after.favorite && after.organized)
        XCTAssertEqual(after.aliases, before.aliases)
        XCTAssertEqual(after.tags, before.tags)
        XCTAssertEqual(after.status, before.status)
        XCTAssertEqual(after.field("Owners"), "[[Team/Jo]]")
        XCTAssertEqual(after.body, "Changed [[Other]]")
        XCTAssertEqual(after.links, ["Other"])
        XCTAssertThrowsError(try after.setting("title", to: "Overwrite"))
    }

    func testUnclosedAndDuplicateHeadersStayInvalidAcrossSavesUntilRepaired() {
        let original = Note(path: "A.md", source: source, modified: .distantPast)
        let broken = original.revised(source: "---\ntype: Draft", modified: .distantPast)
        let repeated = broken.revised(source: "---\ntype: Draft\ntype: Book\n---\n", modified: .distantPast)
        for note in [broken, repeated] {
            XCTAssertTrue(note.invalidFrontmatter)
            XCTAssertEqual(note.type, "Article")
            XCTAssertEqual(note.title, "Design")
            XCTAssertThrowsError(try note.setting("Owners", to: nil))
        }
        let fixed = repeated.revised(source: "---\ntype: Book\n---\n# Final", modified: .distantFuture)
        XCTAssertFalse(fixed.invalidFrontmatter)
        XCTAssertEqual(fixed.type, "Book")
        XCTAssertEqual(fixed.title, "Final")
        XCTAssertFalse(fixed.favorite)
        XCTAssertNil(fixed.field("Owners"))
        let removed = repeated.revised(source: "Just prose.", modified: .distantFuture)
        XCTAssertFalse(removed.invalidFrontmatter)
        XCTAssertEqual(removed.type, "Note")
        XCTAssertEqual(removed.tags, [])
    }

    func testColdMalformedReadDoesNotInventPriorValues() {
        let cold = Note(path: "B.md", source: "---\ntype: [\n---\nText", modified: .distantPast)
        XCTAssertTrue(cold.invalidFrontmatter)
        XCTAssertEqual(cold.tags, [])
        XCTAssertEqual(cold.type, "Note")
        XCTAssertThrowsError(try cold.setting("type", to: "Note"))
    }

    func testOutlineIncludesVirtualTitleAndRetainsRepeatedHeadingsAtDifferentOffsets() throws {
        let body = "## Same\n### Same\n## Same"
        let outline = NoteOutline(body, title: "Plan")
        XCTAssertEqual(outline.items.map(\.title), ["Plan", "Same", "Same", "Same"])
        XCTAssertEqual(outline.items.map(\.level), [1, 2, 3, 2])
        XCTAssertEqual(Set(outline.items.map(\.id)).count, 4)
        XCTAssertEqual(outline.location(of: try XCTUnwrap(outline.items.first), in: body), 0)
        let last = try XCTUnwrap(outline.items.last)
        let expected = (body as NSString).range(of: "## Same", options: .backwards).location
        XCTAssertEqual(outline.location(of: last, in: body), expected)
        XCTAssertNil(outline.location(of: last, in: "changed" + body))
    }

    func testRawOutlineOmitsHeaderAndTheDuplicateTitleButKeepsOtherHeadingAnchors() throws {
        let raw = "\u{FEFF}---\r\n# Ignore header comment\r\ntitle: Plan\r\n---\r\n\r\n# Plan\r\n## Body\r\n# Part 2"
        let outline = NoteOutline(raw, title: "Plan", raw: true)
        XCTAssertEqual(outline.items.map(\.title), ["Plan", "Body", "Part 2"])
        let root = try XCTUnwrap(outline.items.first)
        XCTAssertEqual(outline.location(of: root, in: raw), (raw as NSString).range(of: "# Plan").location)
        let empty = NoteOutline("", title: "Plan")
        XCTAssertEqual(empty.items.map(\.title), ["Plan"])
        XCTAssertEqual(empty.location(of: try XCTUnwrap(empty.items.first), in: ""), 0)
    }
}
