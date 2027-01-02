import XCTest
@testable import TolariaCore

final class NoteOutlineTests: XCTestCase {
    func testEveryLineOfATableOrFenceHasTheSameNeighbors() {
        let fragments = [
            "| A | B |\r\n| --- | --- |\n| 1 | 2 |",
            "```swift\nlet place = \"🌊\"\r\n\r\nprint(place)\n```",
            "$$\r\nx + y\n$$",
            "<details>\r\n\r\n# Hidden\n</details>"
        ]
        for fragment in fragments {
            let prefix = "\u{FEFF}---\r\n# Hidden\r\n---\r\n# Walk 🌊\r\n"
            let text = prefix + fragment + "\r\n## Return"
            let outline = NoteOutline(text, title: "Walk 🌊", raw: true)
            XCTAssertEqual(outline.blocks.count, 3)
            for line in BlockLine.lines(fragment) {
                let offset = prefix.utf16.count + line.offset + line.raw.utf16.count
                let caret = NSRange(location: offset, length: 0)
                XCTAssertEqual(outline.adjacent(to: caret, forward: false)?.title, "Walk 🌊", line.raw)
                XCTAssertEqual(outline.adjacent(to: caret, forward: true)?.title, "Return", line.raw)
            }
        }
    }

    func testBlankSeparatorDoesNotBelongToPreviousFence() throws {
        let prefix = "```swift\r\nlet x = 1\r\n```\r\n"
        let text = prefix + "\r\n\nAfter"
        let outline = NoteOutline(text)
        let caret = NSRange(location: prefix.utf16.count, length: 0)
        let previous = try XCTUnwrap(outline.adjacent(to: caret, forward: false))
        XCTAssertEqual(outline.location(of: previous, in: text), 0)
        XCTAssertNil(outline.location(of: previous, in: text + "!"))
        XCTAssertEqual(outline.adjacent(to: caret, forward: true)?.title, "After")
    }

    func testUnclosedFenceStaysOneBlockThroughEndOfInput() {
        let text = "Before\n~~~text\r\n# Hidden\r\n"
        let outline = NoteOutline(text)
        let end = NSRange(location: text.utf16.count, length: 0)
        XCTAssertEqual(outline.adjacent(to: end, forward: false)?.title, "Before")
        XCTAssertNil(outline.adjacent(to: end, forward: true))
        XCTAssertNil(outline.adjacent(to: NSRange(location: 2, length: 1), forward: true))
        XCTAssertNil(outline.adjacent(to: NSRange(location: end.location + 1, length: 0), forward: false))
    }
}
