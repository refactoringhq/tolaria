import XCTest
@testable import TolariaCore

final class SourceCommandTests: XCTestCase {
    func testCompletionUsesOnlySourceTriggers() {
        for text in ["See [[Al", "@Pat", ":smi"] {
            let caret = NSRange(location: text.utf16.count, length: 0)
            XCTAssertNotNil(MarkdownCompletion(in: text, selection: caret, sourceMode: true))
            XCTAssertNil(MarkdownCompletion(in: text, selection: caret, composing: true, sourceMode: true))
        }
        for text in ["/di", "![[Al", "#tag", "~~~\n[[Al"] {
            let caret = NSRange(location: text.utf16.count, length: 0)
            XCTAssertNil(MarkdownCompletion(in: text, selection: caret, sourceMode: true))
        }
    }

    func testBareWikiFeedsThePickerAndSelectedWikiPlacesCaretAfterClosingMarks() {
        let caret = NSRange(location: 4, length: 0)
        let start = MarkdownAction.wikilink.edit(in: "See ", selection: caret, sourceMode: true)
        XCTAssertEqual(start.applying(to: "See "), "See [[")
        XCTAssertEqual(start.selection, NSRange(location: 6, length: 0))
        let text = "See Project Alpha"
        let span = NSRange(location: 4, length: 13)
        let wiki = MarkdownAction.wikilink.edit(in: text, selection: span, sourceMode: true)
        XCTAssertEqual(wiki.applying(to: text), "See [[Project Alpha]]")
        XCTAssertEqual(wiki.selection, NSRange(location: 21, length: 0))
    }

    func testCaretAfterInlineAndParagraphFormatting() {
        let selection = NSRange(location: 5, length: 4)
        let bold = MarkdownAction.bold.edit(in: "Make this important", selection: selection, sourceMode: true)
        XCTAssertEqual(bold.selection, NSRange(location: 13, length: 0))
        let heading = MarkdownAction.heading2.edit(in: "# Old heading\nBody",
                                                   selection: NSRange(location: 2, length: 0), sourceMode: true)
        XCTAssertEqual(heading.selection, NSRange(location: 14, length: 0))
        let lines = NSRange(location: 0, length: 7)
        let ordered = MarkdownAction.orderedList.edit(in: "One\nTwo", selection: lines, sourceMode: true)
        XCTAssertEqual(ordered.selection, NSRange(location: 13, length: 0))
    }

    func testLocalizedPlaceholdersRemainSelected() {
        let cursor = NSRange(location: 5, length: 0)
        let link = MarkdownAction.link.edit(in: "Read ", selection: cursor, sourceMode: true, placeholder: "link text")
        XCTAssertEqual(link.applying(to: "Read "), "Read [link text](https://)")
        XCTAssertEqual(link.selection, NSRange(location: 6, length: 9))
        let italic = MarkdownAction.italic.edit(in: "Ciao ", selection: cursor, sourceMode: true, placeholder: "testo")
        XCTAssertEqual(italic.applying(to: "Ciao "), "Ciao *testo*")
        XCTAssertEqual(italic.selection, NSRange(location: 6, length: 5))
        let code = MarkdownAction.codeBlock.edit(in: "Intro", selection: cursor, sourceMode: true, placeholder: "code")
        XCTAssertEqual(code.selection, NSRange(location: 15, length: 4))
    }
}
