import XCTest
@testable import TolariaCore

final class EditorDisplayTests: XCTestCase {
    func testHeaderUsesFirstRealH1AnywhereWithoutShowingMarkup() {
        let body = "Intro\n## Context\n~~~\n# Example\n~~~\n# **Current** [plan](notes.md) 🌍\n# Later"
        XCTAssertEqual(EditorDisplay.title(in: body), "Current plan 🌍")
        XCTAssertNil(EditorDisplay.title(in: "text\n## Not a title\n```\n# Example\n```"))
        XCTAssertNil(EditorDisplay.title(in: "# \n"))
    }

    func testBackspaceAtEndOfHiddenLinkRemovesVisibleCharacterAndPreservesAddress() {
        let text = "A [day🌙](notes.md)"
        let input = text as NSString
        let remove = NSRange(location: input.length - 1, length: 1)
        let result = EditorDisplay.backspace(remove, in: text, tokens: MarkdownSyntax.tokens(in: text, editor: true))
        XCTAssertEqual(result?.applying(to: text), "A [day](notes.md)")
        XCTAssertEqual(result?.selection.location, 6)
    }

    func testBackspaceAtContentEndRemovesEmptyMarkupWithoutExposingDestination() {
        for text in ["[a](notes.md)", "**a**", "[[file|a]]", "![a](x.png)"] {
            let tokens = MarkdownSyntax.tokens(in: text, editor: true)
            let range = (text as NSString).range(of: "a")
            let edit = EditorDisplay.backspace(range, in: text, tokens: tokens)
            XCTAssertEqual(edit?.applying(to: text), "", text)
        }
    }

    func testTargetsAndBlockSyntaxSurviveAtTheLastVisibleCharacter() {
        for (text, expected) in [
            ("# a", "# "), ("# **a**", "# "), ("[[Plan]]", "[[Plan|Pla]]"),
            ("Great!**[a](url)**", "Great!"), ("![[photo.png]]", "")
        ] {
            let tokens = MarkdownSyntax.tokens(in: text, editor: true)
            let range = NSRange(location: text.utf16.count - 1, length: 1)
            let result = EditorDisplay.backspace(range, in: text, tokens: tokens)
            XCTAssertEqual((result ?? MarkdownEdit(range, "")).applying(to: text), expected, text)
        }
    }

    func testBackspaceAtStartOfAliasNeverDeletesTheTargetSeparator() {
        let text = "[[file|a]]"
        let range = (text as NSString).range(of: "|")
        let result = EditorDisplay.backspace(range, in: text, tokens: MarkdownSyntax.tokens(in: text, editor: true))
        XCTAssertEqual(result?.applying(to: text), text)
        XCTAssertEqual(result?.selection.location, 0)
    }

    func testLinkInsideEmphasisStaysClickableInReader() {
        let parsed = ReadingInline.parse("**read [day](notes.md)**")
        XCTAssertEqual(parsed.first { $0.label == "day" }?.destination, "notes.md")
    }

    func testEditingWikiLabelPreservesTargetAndReplacingAcrossLinkKeepsTheRest() {
        check("See [[Atlas]]", range: "tl", inserting: "r", expected: "See [[Atlas|Aras]]")
        check("See [Atlas](notes.md) now", range: "See [At", inserting: "", expected: "[las](notes.md) now")
        check("See [Atlas](notes.md) now", range: "as](notes.md) now", inserting: "!", expected: "See [Atl](notes.md)!")
        check("See [[file|Note]]", range: "Note", inserting: "", expected: "See ")
    }

    func testLineBreakInLinkKeepsBothHalvesOfLabel() {
        let text = "[Atlas](notes.md)"
        let tokens = MarkdownSyntax.tokens(in: text, editor: true)
        let point = NSRange(location: 3, length: 0)
        let change = EditorLinkEdit.adjusted(point, inserting: "\n", in: text, tokens: tokens)
        XCTAssertEqual(change?.applying(to: text), "[At](notes.md)\n[las](notes.md)")
    }

    private func check(_ text: String, range: String, inserting: String, expected: String) {
        let tokens = MarkdownSyntax.tokens(in: text, editor: true)
        let selection = (text as NSString).range(of: range)
        let change = EditorLinkEdit.adjusted(selection, inserting: inserting, in: text, tokens: tokens)
        XCTAssertEqual(change?.applying(to: text), expected)
    }

    func testTrailingBracketIsEncodedInsideLabel() {
        let text = "[A](url)"
        let tokens = MarkdownSyntax.tokens(in: text, editor: true)
        let point = NSRange(location: 2, length: 0)
        let change = EditorLinkEdit.adjusted(point, inserting: "]", in: text, tokens: tokens)
        XCTAssertEqual(change?.applying(to: text), #"[A\]](url)"#)
    }

    func testEmptyCaptionNeverEditsTheImagePath() {
        let text = "![](attachments/Plant.png)"
        check(text, range: "Plant", inserting: "Note", expected: text)
        check(text, range: ")", inserting: "", expected: "")
    }

    func testSelectionCrossingPictureAndLinkKeepsTheUnselectedLabel() {
        check("![](p.png) [Atlas](notes.md)", range: "![](p.png) [At", inserting: "", expected: "[las](notes.md)")
    }

    func testDeletingEscapedPunctuationRestoresOriginalLink() {
        let text = #"[A\]](url)"#
        let tokens = MarkdownSyntax.tokens(in: text, editor: true)
        let change = EditorLinkEdit.adjusted(NSRange(location: 3, length: 1), inserting: "", in: text, tokens: tokens)
        XCTAssertEqual(change?.applying(to: text), "[A](url)")
        let end = NSRange(location: text.utf16.count - 1, length: 1)
        let backspace = EditorDisplay.backspace(end, in: text, tokens: tokens)
        XCTAssertEqual(backspace?.applying(to: text), "[A](url)")
    }

    func testTableLabelEditDoesNotAddAColumn() {
        let text = "| Name | Date |\n| --- | --- |\n| [[Atlas]] | May |"
        let expected = text.replacingOccurrences(of: "Atlas", with: #"Atlas\|Aras"#)
        check(text, range: "tl", inserting: "r", expected: expected)
    }

    func testCaretCannotEditInvisibleAddressOrFormatting() {
        let tokens = MarkdownSyntax.tokens(in: "A [day](notes.md) end")
        XCTAssertEqual(EditorDisplay.caret(13, previous: 17, tokens: tokens), 6)
        XCTAssertEqual(EditorDisplay.caret(7, previous: 6, tokens: tokens), 17)
        XCTAssertEqual(EditorDisplay.caret(4, previous: 5, tokens: tokens), 4)
    }

    func testNestedStyleKeepsItsClosingMarkersWhenBackspacing() {
        let text = "**read [day](notes.md)**"
        let remove = NSRange(location: text.utf16.count - 1, length: 1)
        let result = EditorDisplay.backspace(remove, in: text, tokens: MarkdownSyntax.tokens(in: text, editor: true))
        XCTAssertEqual(result?.applying(to: text), "**read [da](notes.md)**")
    }

    func testBackspaceRemovesEmptyStyleAndLeavesOrdinaryEditsToTextKit() {
        let text = "**a**"
        let tokens = MarkdownSyntax.tokens(in: text, editor: true)
        let result = EditorDisplay.backspace(NSRange(location: 4, length: 1), in: text, tokens: tokens)
        XCTAssertEqual(result?.applying(to: text), "")
        XCTAssertNil(EditorDisplay.backspace(NSRange(location: 0, length: 3), in: text, tokens: tokens))
        XCTAssertNil(EditorDisplay.backspace(NSRange(location: 2, length: 1), in: text, tokens: []))
    }
}
