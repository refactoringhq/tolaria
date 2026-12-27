import XCTest
@testable import TolariaCore

final class MarkdownSectionTests: XCTestCase {
    func testStopsAtPeerOrTitleAndKeepsChildHeadingsAndFencesInside() {
        let body = "Intro 🗺️\r\n### Child\r\n```\r\n## Example\r\n```\r\n"
        let text = "# Title\r\n## First\r\n" + body + "## Second\r\nMore\r\n# New\r\nEnd"
        let sections = sections(in: text)
        XCTAssertEqual(sections.map(\.title), ["First", "Second"])
        XCTAssertEqual(sections.map { (text as NSString).substring(with: $0.body) }, [body, "More\r\n"])
        XCTAssertEqual(sections.map { (text as NSString).substring(with: $0.heading) }, ["First", "Second"])
    }

    func testNoControlForEmptyBodyOrHeadingLikeText() {
        let text = "## Empty\n \n## Next\n\n## \n> ## Quote\n    ## Code\n## Last"
        XCTAssertTrue(sections(in: text).isEmpty)
    }

    func testDuplicateTitlesKeepIndependentRangesThroughTheFinalCharacter() {
        let text = "## Same\n- [ ] Buy fruit\n## Same\nRead 📖"
        let items = sections(in: text)
        XCTAssertEqual(items.count, 2)
        XCTAssertEqual(items.map { (text as NSString).substring(with: $0.body) }, ["- [ ] Buy fruit\n", "Read 📖"])
    }

    func testReadingSectionsPreserveRowIdentityAndTaskSourceOffsets() throws {
        let text = "---\ntype: Note\n---\n## Day\n### Part\n~~~/\n## Example\n~~~\n## Day\n- [ ] Next\n# End"
        let document = ReadingDocument(source: text)
        let outline = ReadingSections(document.rows)
        XCTAssertEqual(outline.headings, [0, 5])
        let visible = outline.visible(folding: [0])
        XCTAssertEqual(visible.map(\.line), [0, 5, 6, 7])
        let task = try XCTUnwrap(visible.first { $0.text == "Next" })
        let change = try XCTUnwrap(document.toggle(line: task.line))
        XCTAssertEqual(change.applied(to: text, writable: true), text.replacingOccurrences(of: "[ ]", with: "[x]"))
        XCTAssertEqual(outline.visible(folding: [0, 5]).map(\.line), [0, 5, 7])
    }

    private func sections(in text: String) -> [MarkdownSection] {
        MarkdownSection.collect(in: text as NSString, tokens: MarkdownSyntax.tokens(in: text))
    }
}
