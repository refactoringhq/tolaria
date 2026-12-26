import Foundation
import XCTest
@testable import TolariaCore

final class MarkdownSourceBlockTests: XCTestCase {
    func testMathCommandUsesDisplayDelimitersSoItReopensAsABlock() {
        let selection = NSRange(location: 0, length: 5)
        let change = MarkdownAction.mathBlock.slashEdit(in: "/math", range: selection)
        XCTAssertEqual(change.applying(to: "/math"), "$$\n\\sqrt{a^2 + b^2}\n$$")
    }

    func testOneCodeBlockChangesPreservingCRLFIndentAttributesAndAdjacentContent() throws {
        let start = "# 🍎\r\n\r\n"
        let end = "\r\n\r\n```mermaid\r\nflowchart TD\r\n```\r\n"
        let text = start + "  ~~~js title=\"X\"  {1}\r\n  old\r\n  ~~~" + end
        let blocks = MarkdownBlocks(text)
        XCTAssertEqual(blocks.sources.map(\.kind), [.code, .mermaid])
        var block = try XCTUnwrap(blocks.sources.first)
        XCTAssertEqual(block.content, "old")
        XCTAssertEqual(block.language, "js")
        XCTAssertEqual(block.metadata, "title=\"X\"  {1}")
        XCTAssertNil(blocks.edit(block, in: text))
        block.content = "if ready {\n  ship()\n}\n~~~"
        block.language = "ts"
        let edit = try XCTUnwrap(blocks.edit(block, in: text))
        let replacement = "  ~~~~ts title=\"X\"  {1}\r\n  if ready {\r\n    ship()\r\n  }\r\n  ~~~\r\n  ~~~~"
        XCTAssertEqual(edit.applying(to: text), start + replacement + end)
    }

    func testCodeInfoChangeLeavesLiteralBodyBytesAndOriginalFenceLengths() throws {
        let text = "  ```js {1}\n  a  \r\n\nb\n  `````  "
        let blocks = MarkdownBlocks(text)
        var block = try XCTUnwrap(blocks.sources.first)
        block.metadata = "{2}"
        let expected = text.replacingOccurrences(of: "{1}", with: "{2}")
        XCTAssertEqual(blocks.edit(block, in: text)?.applying(to: text), expected)
        block.metadata = "{3}\nforged"
        XCTAssertNil(blocks.edit(block, in: text))
    }

    func testMathAndMermaidRetainKindAndRefuseAnAmbiguousClosingDelimiter() throws {
        let source = "  $$\n  x + y\n  $$\n```mermaid title=\"Flow\"\ngraph LR\n```"
        let blocks = MarkdownBlocks(source)
        var math = try XCTUnwrap(blocks.sources.first)
        XCTAssertEqual(math.kind, .math)
        XCTAssertEqual(math.content, "x + y")
        math.content = "x\ny"
        let newText = source.replacingOccurrences(of: "x + y", with: "x\n  y")
        XCTAssertEqual(blocks.edit(math, in: source)?.applying(to: source), newText)
        math.content = "x\n$$\ny"
        XCTAssertNil(blocks.edit(math, in: source))
        var diagram = try XCTUnwrap(blocks.sources.last)
        diagram.content = "flowchart LR"
        let updated = source.replacingOccurrences(of: "graph LR", with: diagram.content)
        XCTAssertEqual(blocks.edit(diagram, in: source)?.applying(to: source), updated)
    }

    func testLiteralAndUnfinishedSourcesNeverOfferAnEditor() {
        let snippets = [
            "    ```ts\n    literal\n    ```", "    ```tldraw id=\"x\"\n    {}\n    ```",
            "<details>\n```js\nsource\n```\n</details>", "<!--\n$$\nliteral\n$$\n-->",
            "```js\nunclosed\n| A | B |\n| --- | --- |", "$$\nunclosed"
        ]
        for text in snippets {
            let blocks = MarkdownBlocks(text)
            XCTAssertTrue(blocks.sources.isEmpty)
            XCTAssertTrue(blocks.tables.isEmpty)
        }
    }

    func testStaleOrForeignSourceNeverOverwritesAnotherNote() throws {
        let text = "```swift\nprint()\n```"
        let blocks = MarkdownBlocks(text)
        var block = try XCTUnwrap(blocks.sources.first)
        block.content = "new"
        XCTAssertNil(blocks.edit(block, in: text + " "))
        XCTAssertNil(MarkdownBlocks(text).edit(block, in: text))
        XCTAssertNil(MarkdownBlocks("").edit(block, in: ""))
    }
}
