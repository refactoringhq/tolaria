import XCTest
@testable import TolariaCore

final class SectionProgressTests: XCTestCase {
    func testCountsOnlyRealTasksInEachFoldableSection() {
        let source = """
        # Trip
        - [x] Unrelated
        ## Pack
        - [x] Boots
        ### Clothing
        - [ ] Coat
        ~~~md
        - [x] Code example
        ~~~
        ## Route
        - [ ] Map
        # Appendix
        - [x] Unrelated
        ## Weather
        Blue sky
        """
        let sections = MarkdownSection.collect(in: source as NSString, tokens: MarkdownSyntax.tokens(in: source))
        XCTAssertEqual(sections.map(\.title), ["Pack", "Route", "Weather"])
        XCTAssertEqual(sections.map(\.progress), [
            SectionProgress(completed: 1, total: 2), SectionProgress(completed: 0, total: 1), nil
        ])
    }

    func testRefreshKeepsOffsetsStableWhenCheckingABox() {
        let body = "## 🏕️ Plans\r\n- [ ] Camp\r\n## Next\r\nNotes"
        let done = body.replacingOccurrences(of: "[ ]", with: "[x]")
        let first = MarkdownSection.collect(in: body as NSString, tokens: MarkdownSyntax.tokens(in: body))
        let second = MarkdownSection.collect(in: done as NSString, tokens: MarkdownSyntax.tokens(in: done))
        XCTAssertEqual(first.map(\.body), second.map(\.body))
        XCTAssertEqual(second.first?.progress, SectionProgress(completed: 1, total: 1))
    }
}
