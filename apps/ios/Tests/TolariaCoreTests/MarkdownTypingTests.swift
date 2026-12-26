import XCTest
@testable import TolariaCore

final class MarkdownTypingTests: XCTestCase {
    func testArrowsReplaceOnlyTheTypedSuffixAtAUTF16Caret() throws {
        for (start, typed, result) in [("-", ">", "→"), ("<", "-", "←"), ("<-", ">", "↔"), ("←", ">", "↔"),
                                       ("\\-", ">", "->"), ("\\<", "-", "<-"), ("\\<-", ">", "<->")] {
            let prefix = "⚡️ Plan " + start
            let text = prefix + " next"
            let location = prefix.utf16.count
            let next = prefix + typed + " next"
            var typing = MarkdownTyping()
            typing.observe(text, at: NSRange(location: location, length: 0), inserting: typed)
            let after = NSRange(location: location + 1, length: 0)
            let edit = try XCTUnwrap(typing.consume(MarkdownSelection(after, in: next)))
            XCTAssertEqual(edit.applying(to: next), "⚡️ Plan " + result + " next")
            XCTAssertEqual(edit.selection.location, ("⚡️ Plan " + result).utf16.count)
            XCTAssertNil(typing.consume(MarkdownSelection(after, in: next)))
        }
    }

    func testEscapedThreeCharacterArrowStaysLiteralWhenTypedOneCharacterAtATime() throws {
        var typing = MarkdownTyping()
        typing.observe("\\<", at: NSRange(location: 2, length: 0), inserting: "-")
        let arrow = try XCTUnwrap(typing.consume(MarkdownSelection(NSRange(location: 3, length: 0), in: "\\<-")))
        XCTAssertEqual(arrow.applying(to: "\\<-"), "<-")
        typing.observe("<-", at: arrow.selection, inserting: ">")
        XCTAssertNil(typing.consume(MarkdownSelection(NSRange(location: 3, length: 0), in: "<->")))
    }

    func testCodeSelectionsPasteAndStaleOrComposingInputAreNeverSubstituted() {
        var typing = MarkdownTyping()
        for source in ["code `x -`", "```\ncode -\n```", "`partial -", "    code -", "[label](https://a-b/-)"] {
            let cursor = (source as NSString).range(of: "-", options: .backwards).location + 1
            let after = (source as NSString).replacingCharacters(in: NSRange(location: cursor, length: 0), with: ">")
            typing.observe(source, at: NSRange(location: cursor, length: 0), inserting: ">")
            XCTAssertNil(typing.consume(MarkdownSelection(NSRange(location: cursor + 1, length: 0), in: after)), source)
        }
        let end = NSRange(location: 2, length: 0)
        typing.observe("-a", at: NSRange(location: 1, length: 1), inserting: ">")
        XCTAssertNil(typing.consume(MarkdownSelection(end, in: "->")))
        typing.observe("", at: NSRange(), inserting: "->")
        XCTAssertNil(typing.consume(MarkdownSelection(end, in: "->")))
        typing.observe("-", at: NSRange(location: 1, length: 0), inserting: ">")
        XCTAssertNil(typing.consume(MarkdownSelection(end, in: "->x")))
        typing.observe("-", at: NSRange(location: 1, length: 0), inserting: ">")
        typing.cancel()
        XCTAssertNil(typing.consume(MarkdownSelection(end, in: "->")))
    }

    func testCompletedMathAndHighlightsBecomeSourceBackedTokensWithoutMatchingProse() throws {
        let text = "Use ==marked== and $x^2$ today"
        let tokens = MarkdownSyntax.tokens(in: text)
        let mark = try XCTUnwrap(tokens.first { $0.kind == .highlight })
        let math = try XCTUnwrap(tokens.first { $0.kind == .math })
        XCTAssertEqual((text as NSString).substring(with: mark.content), "marked")
        XCTAssertEqual((text as NSString).substring(with: math.content), "x^2")
        for sample in ["Use $x^2$", "`$x^2$ `", "$5 and $10", "$20M in Q1 and $30M", "\\$x$ ", "$$x$$ "] {
            XCTAssertFalse(MarkdownSyntax.tokens(in: sample).contains { $0.kind == .math }, sample)
        }
        for sample in ["== bad==", "==bad ==", "`==skip==`", "\\==escape=="] {
            XCTAssertFalse(MarkdownSyntax.tokens(in: sample).contains { $0.kind == .highlight }, sample)
        }
    }

    func testAccessoryStateTracksCurrentBlockAndEmphasisAcrossSelectionChanges() {
        XCTAssertEqual(active("# **Hello**", at: 5), [.heading1, .bold])
        XCTAssertEqual(active("- [x] Done", at: 8), [.taskList])
        XCTAssertEqual(active("  3. Item", at: 8), [.orderedList])
        XCTAssertEqual(active("> A [[B]]", at: 7), [.quote, .wikilink])
        XCTAssertEqual(active("Nothing", at: 1), [])
        XCTAssertEqual(active("~~One~~, two", at: 9), [])
        XCTAssertEqual(active("**Word**", at: 2, length: 4), [.bold])
        XCTAssertEqual(active("**Word** rest", at: 2, length: 10), [])
    }

    func testFinancialProseRemainsLiteralInReadingAndEditing() {
        let text = "Between $20M in Q1 and $30M in Q2."
        XCTAssertFalse(ReadingInline.parse(text).contains { $0.equation != nil })
        XCTAssertFalse(MarkdownSyntax.tokens(in: text).contains { $0.kind == .math })
    }

    func testCompletedCodeSpanDoesNotBlockLaterTyping() throws {
        let initial = "`sample` then -"
        var typing = MarkdownTyping()
        typing.observe(initial, at: NSRange(location: initial.utf16.count, length: 0), inserting: ">")
        let end = NSRange(location: initial.utf16.count + 1, length: 0)
        let edit = try XCTUnwrap(typing.consume(MarkdownSelection(end, in: initial + ">")))
        XCTAssertEqual(edit.applying(to: initial + ">"), "`sample` then →")
    }

    private func active(_ text: String, at index: Int, length: Int = 0) -> Set<MarkdownAction> {
        let selection = MarkdownSelection(NSRange(location: index, length: length), in: text)
        return MarkdownAction.active(in: selection, tokens: MarkdownSyntax.tokens(in: text))
    }
}
