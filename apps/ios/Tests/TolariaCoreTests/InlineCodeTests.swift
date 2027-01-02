import XCTest
@testable import TolariaCore

final class InlineCodeTests: XCTestCase {
    func testEmbeddedBackticksStayLiteralAndRoundTripAtUTF16Offsets() throws {
        for value in ["a`[[Secret]] ==mark== $x$ ![](p)", "`before", "after`", "``", " a`b ", "x```y", " a ", "   "] {
            try checkCode(value, after: "🍵 ")
            try checkCode(value, after: "")
        }
    }

    private func checkCode(_ value: String, after prefix: String) throws {
        let original = prefix + value + "\r\n[[Follow]]"
        let selection = NSRange(location: prefix.utf16.count, length: value.utf16.count)
        let apply = MarkdownAction.code.edit(in: original, selection: selection)
        let text = apply.applying(to: original)
        let tokens = MarkdownSyntax.tokens(in: text)
        let code = try XCTUnwrap(tokens.first { $0.kind == .code }, text)
        XCTAssertEqual(code.content, apply.selection, text)
        XCTAssertEqual((text as NSString).substring(with: code.content), value)
        XCTAssertEqual(tokens.compactMap(\.target), ["Follow"])
        XCTAssertTrue(MarkdownBlocks(text).sources.isEmpty)
        let line = (text as NSString).substring(with: code.range)
        XCTAssertEqual(ReadingInline.parse(line), [ReadingInline(label: value, style: .code)])
        let undo = MarkdownAction.code.edit(in: text, selection: apply.selection)
        XCTAssertEqual(undo.applying(to: text), original, text)
        XCTAssertEqual(undo.selection, selection, text)
    }

    func testExamplesDoNotBecomeBacklinksOrHideRealLinksInLaterLines() {
        let text = "`a [[Hidden]]` [[Visible]]\n```a``b [[Hidden]]```\n[[After]]"
        XCTAssertEqual(NotePreview(text).links, ["After", "Visible"])
        let fenced = "```swift\n```fake```\n[[Hidden]]\n```\n[[After]]"
        XCTAssertEqual(NotePreview(fenced).links, ["After"])
    }

    func testPaddingIsOutsideRichSearchAndTappingAtEitherEdgeExitsTheWholeSpan() {
        let text = "See `` `x` `` next"
        let region = (text as NSString).range(of: "`x`")
        XCTAssertEqual(NoteTextSearch(text, query: "`x`", rich: true).ranges, [region])
        XCTAssertEqual(NoteTextSearch(text, query: "`", rich: true).ranges.count, 2)
        for (index, expected) in [(region.location, 4), (NSMaxRange(region), 13)] {
            let action = MarkdownAction.code.edit(in: text, selection: NSRange(location: index, length: 0))
            XCTAssertEqual(action.applying(to: text), text)
            XCTAssertEqual(action.selection, NSRange(location: expected, length: 0))
        }
    }

    func testSmartInputResumesAfterTheClosingRun() {
        XCTAssertNil(arrow(in: "``open -"))
        XCTAssertNil(arrow(in: "``x` -"))
        XCTAssertEqual(arrow(in: "``x`y`` -")?.replacement, "→")
        let code = "``a` [[Secret]]``"
        let prefix = "``a` [[Se"
        let caret = NSRange(location: prefix.utf16.count, length: 0)
        XCTAssertNil(MarkdownCompletion(in: code, selection: caret))
    }

    private func arrow(in text: String) -> MarkdownEdit? {
        var typing = MarkdownTyping()
        typing.observe(text, at: NSRange(location: text.utf16.count, length: 0), inserting: ">")
        let end = NSRange(location: text.utf16.count + 1, length: 0)
        return typing.consume(MarkdownSelection(end, in: text + ">"))
    }

    func testCaretCannotDeleteLiteralTicksOrPartOfAnOpeningMarker() {
        let source = "```a``b```"
        for point in [1, 2, 5, 8, 9] {
            let caret = NSRange(location: point, length: 0)
            let change = MarkdownAction.code.edit(in: source, selection: caret)
            XCTAssertEqual(change.applying(to: source), source)
        }
        let empty = MarkdownAction.code.edit(in: "go ``", selection: NSRange(location: 4, length: 0))
        XCTAssertEqual(empty.applying(to: "go ``"), "go ")
    }

    func testAmbiguousDelimitersDoNotCorruptSurroundingText() {
        for text in ["`left`word", "word`right`", "\\word", "`open word"] {
            let range = (text as NSString).range(of: "word")
            let change = MarkdownAction.code.edit(in: text, selection: range)
            let result = change.applying(to: text)
            XCTAssertEqual(result, text)
            XCTAssertEqual(change.selection, range)
        }
    }

    func testAnEmptySelectionCannotStealAnotherCodeDelimiter() {
        let text = "prefix ``[[Secret]]``"
        let toggle = MarkdownAction.code.edit(in: text, selection: NSRange())
        XCTAssertEqual(toggle.applying(to: text), text)
        XCTAssertTrue(NotePreview(toggle.applying(to: text)).links.isEmpty)
    }

    func testRenameSkipsCodeAfterOneEscapedTick() throws {
        let literal = #"\``[[A]]` and ``a`[[A]]`` "#
        let fixture = try VaultStorageFixture(self)
        let reference = Note(path: "Example.md", source: literal + "[[A]]", modified: .distantPast)
        let target = Note(path: "A.md", source: "# A", modified: .distantPast)
        let files = try [reference, target].map { note in
            try fixture.write(note.source, to: "Documents/Local Vaults/desk/" + note.path)
            return VaultFile(path: note.path, source: note.source, modified: note.modified)
        }
        let snapshot = VaultSnapshot(files: files, folders: [])
        let catalog = try VaultOperationCatalog(snapshot, root: fixture.root, alias: "Lab")
        let change = VaultLinkRewrite(catalog: catalog, moved: ["A.md": "B.md"])
        XCTAssertTrue(NotePreview(literal).links.isEmpty)
        XCTAssertEqual(try change.replacingLinks(in: reference), literal + "[[B]]")
    }
}
