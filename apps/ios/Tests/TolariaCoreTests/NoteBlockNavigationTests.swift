import XCTest
@testable import TolariaCore

final class NoteBlockNavigationTests: XCTestCase {
    func testRawOutlineNeverTreatsAnUnfinishedHeaderAsVisibleContent() {
        let text = "\u{FEFF}---\r\nprivate: confidential\r\n# Hidden"
        let raw = NoteOutline(text, raw: true)
        XCTAssertTrue(raw.blocks.isEmpty)
        XCTAssertTrue(raw.items.isEmpty)
        let titled = NoteOutline(text, title: "Plan", raw: true)
        XCTAssertEqual(titled.blocks.map(\.title), ["Plan"])
        let repaired = NoteOutline(text + "\r\n---\r\n# Visible", raw: true)
        XCTAssertEqual(repaired.blocks.map(\.title), ["Visible"])
    }

    func testBlocksUseSourceOffsetsAndOnlyOneRowPerTableOrFence() throws {
        let body = """
        # Walk 🌊
        A **coastal** walk

        - [ ] Pack
          - Water
        > Go
        | Stop | Time |
        | --- | --- |
        | Beach | 8 |
        ```swift
        # not a heading
        print(42)
        ```
        ## Home
        """
        let outline = NoteOutline(body, title: "Walk 🌊")
        XCTAssertEqual(outline.items.map(\.title), ["Walk 🌊", "Home"])
        XCTAssertFalse(outline.showsBlocksByDefault)
        let starts = ["# Walk", "A **", "- [ ]", "  -", "> Go", "| Stop", "```swift", "## Home"]
        XCTAssertEqual(outline.blocks.map { outline.location(of: $0, in: body) },
                       starts.map { (body as NSString).range(of: $0).location })
        XCTAssertEqual(outline.blocks.dropFirst().first?.title, "A coastal walk")
        XCTAssertEqual(outline.blocks.first { $0.kind == .table }?.title, "Stop · Time")
        let code = try XCTUnwrap(outline.blocks.first { $0.kind == .source(.code) })
        XCTAssertEqual(code.title, "swift")
        XCTAssertNil(outline.location(of: code, in: body.replacingOccurrences(of: "Go", with: "Up")))
    }

    func testRawOutlineKeepsOriginalLineEndingsAndSkipsFrontmatter() throws {
        let text = "\u{FEFF}---\r\n# Hidden\r\n---\r\n\r\n# 🍇\r\n\r\nA\r\nA\n$$\nx+y\n$$\n***"
        let outline = NoteOutline(text, title: "🍇", raw: true)
        XCTAssertTrue(outline.showsBlocksByDefault)
        XCTAssertEqual(outline.blocks.map(\.title), ["🍇", "A", "A", "", ""])
        XCTAssertEqual(Set(outline.blocks.map(\.id)).count, 5)
        let math = try XCTUnwrap(outline.blocks.first { $0.kind == .source(.math) })
        XCTAssertEqual(outline.location(of: math, in: text), (text as NSString).range(of: "$$").location)
        XCTAssertEqual(outline.blocks.last?.kind, .rule)
    }

    func testVirtualTitleDoesNotHideTheFirstBodyBlock() {
        let body = "Intro\n# Other\n\n~~~mermaid\nA --> B\n~~~\n```tldraw\n{}\n```"
        let outline = NoteOutline(body, title: "Title")
        XCTAssertEqual(outline.items.map(\.title), ["Title", "Other"])
        XCTAssertEqual(outline.blocks.map(\.kind), [
            .heading(1), .text, .heading(1), .source(.mermaid), .source(.whiteboard)
        ])
        XCTAssertEqual(outline.blocks.map(\.id).prefix(2), [-1, 0])
    }

    func testNoSectionsDefaultsToBlocksAndAnUnclosedFenceStaysTogether() {
        let body = "No title\n\n```\n# literal\nmore code"
        let outline = NoteOutline(body)
        XCTAssertTrue(outline.items.isEmpty)
        XCTAssertTrue(outline.showsBlocksByDefault)
        XCTAssertEqual(outline.blocks.count, 2)
        XCTAssertEqual(outline.blocks.last?.id, (body as NSString).range(of: "```").location)
        XCTAssertTrue(NoteOutline("").blocks.isEmpty)
    }
}
