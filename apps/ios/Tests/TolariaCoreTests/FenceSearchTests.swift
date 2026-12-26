import XCTest
@testable import TolariaCore

final class FenceSearchTests: XCTestCase {
    func testRichFindMatchesCodeTextButProtectsItsLanguageAndOptions() throws {
        let block = "```swift  title=Swift\nlet swift = \"**Swift**\"\n```"
        let text = "🍎 **Swift** guide\n\n" + block
        let rich = NoteTextSearch(text, query: "swift", rich: true)
        XCTAssertEqual(rich.ranges.count, 3)
        XCTAssertEqual(NoteTextSearch(text, query: "swift").ranges.count, 5)
        XCTAssertTrue(NoteTextSearch(text, query: "```", rich: true).ranges.isEmpty)
        let change = try XCTUnwrap(rich.replacement(in: text, at: nil, value: "Kotlin"))
        let updated = "🍎 **Kotlin** guide\n\n```swift  title=Swift\nlet Kotlin = \"**Kotlin**\"\n```"
        XCTAssertEqual(change.applying(to: text), updated)
        let literal = NoteTextSearch(text, query: "**Swift**", rich: true)
        XCTAssertEqual(literal.ranges, [(text as NSString).range(of: "**Swift**", options: .backwards)])
    }

    func testDiagramAndWhiteboardPayloadsAreOnlySearchableInSourceMode() throws {
        let data = "```mermaid\ngraph TD\n  pen --> brush\n```\n~~~tldraw pen\n{\"tool\":\"pen\"}\n~~~"
        let text = data + "\npen"
        let find = NoteTextSearch(text, query: "pen", rich: true)
        XCTAssertEqual(find.ranges.count, 1)
        let change = try XCTUnwrap(find.replacement(in: text, at: nil, value: "pencil"))
        XCTAssertEqual(change.applying(to: text), data + "\npencil")
        let raw = NoteTextSearch(text, query: "pen")
        XCTAssertEqual(raw.ranges.count, 4)
        let rawEdit = try XCTUnwrap(raw.replacement(in: text, at: nil, value: "ink"))
        XCTAssertEqual(rawEdit.applying(to: text), text.replacingOccurrences(of: "pen", with: "ink"))
    }

    func testSingleReplaceKeepsTheCursorAndMixedEndingsWithALongerCloser() throws {
        let start = "🦊\n  ~~~  js  more \r\n"
        let end = "\n  ![code](example.png)\r\n ~~~~~~ \r\nEnd"
        let text = start + "  TOKEN" + end
        let find = NoteTextSearch(text, query: "TOKEN", rich: true)
        let change = try XCTUnwrap(find.replacement(in: text, at: 0, value: "~~~~"))
        let beforeCursor = "🦊\n  ~~~~~  js  more \r\n  ~~~~"
        let saved = change.applying(to: text)
        XCTAssertEqual(Array(saved.utf8), Array((beforeCursor + end).utf8))
        XCTAssertEqual(change.selection, NSRange(location: beforeCursor.utf16.count, length: 0))
        XCTAssertEqual(NoteTextSearch(text, query: "example.png", rich: true).ranges.count, 1)
        XCTAssertEqual(MarkdownBlocks(saved).sources.first?.content, "~~~~\n![code](example.png)")
    }

    func testReplaceAllWidensEachFenceOnceAndAccountsForTableOffsets() throws {
        let original = "```txt\nXXX\n```\n| X | Q |\n| --- | --- |\n| Y | X |\n~~~\nXXXX\n~~~\nX"
        let search = NoteTextSearch(original, query: "X", rich: true)
        let change = try XCTUnwrap(search.replacement(in: original, at: nil, value: "`"))
        let saved = change.applying(to: original)
        XCTAssertEqual(saved, "````txt\n```\n````\n| ` | Q |\n| --- | --- |\n| Y | ` |\n~~~\n````\n~~~\n`")
        XCTAssertEqual(MarkdownBlocks(saved).sources.map(\.content), ["```", "````"])
        XCTAssertEqual(MarkdownBlocks(saved).tables.count, 1)
    }

    func testDeletingMatchesThatJoinDelimitersDoesNotSplitTheBlock() throws {
        let text = "```\n`x`x`\nend\n```\n\n~~~\n~~xx~\n~~~"
        let search = NoteTextSearch(text, query: "(x)", regex: true, rich: true)
        let change = try XCTUnwrap(search.replacement(in: text, at: nil, value: ""))
        let saved = change.applying(to: text)
        XCTAssertEqual(saved, "````\n```\nend\n````\n\n~~~~\n~~~\n~~~~")
        XCTAssertEqual(MarkdownBlocks(saved).sources.map(\.content), ["```\nend", "~~~"])
    }

    func testReplacingAnIdentifierKeepsExistingInlineRunsAndMetadata() throws {
        let source = "```swift\nlet token = \"`````\"\n```"
        let find = NoteTextSearch(source, query: "token", rich: true)
        let same = try XCTUnwrap(find.replacement(in: source, at: 0, value: "token"))
        XCTAssertEqual(same.applying(to: source), source)
        let edit = try XCTUnwrap(find.replacement(in: source, at: nil, value: "name"))
        XCTAssertEqual(edit.applying(to: source), source.replacingOccurrences(of: "token", with: "name"))
    }

    func testCodeFollowsTheBlockParserWhenAnHTMLExampleContainsAFence() throws {
        let start = "<pre>\n~~~\n</pre>\n\n~~~\n"
        let end = "\n~~~\n![](X.png)"
        let text = start + "**X**" + end
        let rich = NoteTextSearch(text, query: "X", rich: true)
        XCTAssertEqual(rich.ranges.count, 1)
        let change = try XCTUnwrap(rich.replacement(in: text, at: nil, value: ""))
        XCTAssertEqual(change.applying(to: text), start + "****" + end)
    }

    func testFindCanReachProseAfterALargeWhiteboard() {
        let payload = String(repeating: "x", count: 1_000_000)
        let text = "~~~tldraw\n" + payload + "\n~~~\nNext"
        let rich = NoteTextSearch(text, query: "Next", rich: true)
        XCTAssertNil(rich.problem)
        XCTAssertEqual(rich.ranges, [(text as NSString).range(of: "Next")])
    }

    func testNonstandardLineBreaksBeforeADiagramKeepTheFollowingTextSearchable() {
        for separator in ["\u{000B}", "\u{000C}"] {
            let text = "intro" + separator + "~~~mermaid\n**X**\n~~~\nAfter diagram\nMore prose"
            let rich = NoteTextSearch(text, query: "After", rich: true)
            XCTAssertEqual(rich.ranges, [(text as NSString).range(of: "After")])
            XCTAssertTrue(NoteTextSearch(text, query: "X", rich: true).ranges.isEmpty)
        }
    }

    func testUnclosedFencesStayLiteralAndRawEditsDoNotRepairDelimiters() throws {
        let partial = "```swift\nsample"
        XCTAssertEqual(NoteTextSearch(partial, query: "swift", rich: true).ranges.count, 1)
        let text = partial + "\n```"
        let search = NoteTextSearch(text, query: "sample")
        let edit = try XCTUnwrap(search.replacement(in: text, at: 0, value: "```"))
        XCTAssertEqual(edit.applying(to: text), "```swift\n```\n```")
    }
}
