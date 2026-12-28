import XCTest
@testable import TolariaCore

final class EditorFormulaTests: XCTestCase {
    func testEquationsAtPunctuationAndLineEndKeepExactRanges() {
        let text = #"🌿 Area $a_b+c_d$, then $$\frac{x}{y}$$ and $x^2$"#
        let formulas = tokens(text)
        XCTAssertEqual(formulas.map { (text as NSString).substring(with: $0.content) },
                       ["a_b+c_d", #"\frac{x}{y}"#, "x^2"])
        XCTAssertEqual(formulas.map { (text as NSString).substring(with: $0.range) },
                       ["$a_b+c_d$", #"$$\frac{x}{y}$$"#, "$x^2$"])
    }

    func testCodeLinksEscapesAndPricesStayLiteral() {
        for text in ["\u{60}$a$\u{60}", "[$x$](note.md)", #"Cost \$x$"#, "$20M in Q1 and $30M",
                     "$10–$20", "$ incomplete", "~~~\n$a$ \n~~~"] {
            XCTAssertTrue(tokens(text).isEmpty, text)
        }
    }

    func testSelectingOneFormulaKeepsTheOtherAndBothDelimiters() throws {
        let before = "# Proof\n\n🌱 $x^2$ and $x^2$."
        let second = try XCTUnwrap(tokens(before).last)
        let draft = DraftBuffer(path: "Proof.md", original: before)
        let changed = MarkdownEdit(second.content, "y^3").applying(to: before)
        XCTAssertEqual(draft.sourceForBody(changed), "# Proof\n\n🌱 $x^2$ and $y^3$.")
        XCTAssertEqual(draft.sourceForBody(before), before)
    }

    func testFailedEquationPreviewKeepsLiteralBackspaceAndCaret() {
        let text = #"$\invalidMacro{a}$"#
        let end = text.utf16.count
        let spans = tokens(text)
        XCTAssertEqual(spans.count, 1)
        XCTAssertNil(EditorDisplay.backspace(NSRange(location: end - 1, length: 1), in: text, tokens: spans))
        XCTAssertEqual(EditorDisplay.caret(1, previous: 0, tokens: spans), 1)
    }

    func testArrowShortcutsMustLeaveEquationSourceAlone() {
        for text in ["$a-$.", "$$a-$$", "$a-$"] {
            var typing = MarkdownTyping()
            let caret = NSRange(location: NSMaxRange((text as NSString).range(of: "a-")), length: 0)
            typing.observe(text, at: caret, inserting: ">")
            let expected = MarkdownEdit(caret, ">").applying(to: text)
            let after = NSRange(location: caret.location + 1, length: 0)
            XCTAssertNil(typing.consume(MarkdownSelection(after, in: expected)))
        }
    }

    func testInvalidCommandDoesNotConsumeFollowingEquations() {
        let text = "$\\invalidMacro{a}$\n\nArea $x^2$ and $x^2$.\n\n$\\frac{x}{y}$"
        XCTAssertEqual(tokens(text).count, 4)
    }

    func testDisplayBlockKeepsLineBreaksAndIgnoresCodeExamples() throws {
        let before = "~~~\n$$\nx\n$$\n~~~\n\n$$\r\nx+y\r\n=z\r\n$$\r\nAfter"
        let found = tokens(before)
        XCTAssertEqual(found.count, 1)
        let item = try XCTUnwrap(found.first)
        XCTAssertEqual((before as NSString).substring(with: item.content), "x+y\r\n=z")
        XCTAssertEqual((before as NSString).substring(with: item.range), "$$\r\nx+y\r\n=z\r\n$$")
        let updated = MarkdownEdit(item.content, "abc").applying(to: before)
        XCTAssertEqual(updated, before.replacingOccurrences(of: "x+y\r\n=z", with: "abc"))
        XCTAssertTrue(tokens("$$\n").isEmpty)
        XCTAssertTrue(tokens("$$\n$$\n").isEmpty)
    }

    func testReplacingDisplayBodyPreservesParagraphSeparator() throws {
        let input = "$$\nx\u{2029}$$\nAfter"
        let token = try XCTUnwrap(tokens(input).first)
        XCTAssertEqual(MarkdownEdit(token.content, "y").applying(to: input), "$$\ny\u{2029}$$\nAfter")
    }

    private func tokens(_ text: String) -> [MarkdownToken] {
        MarkdownSyntax.tokens(in: text, editor: true).filter { $0.kind == .math }
    }
}
