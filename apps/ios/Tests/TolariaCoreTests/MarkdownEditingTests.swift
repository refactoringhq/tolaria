import Foundation
import XCTest
@testable import TolariaCore

final class MarkdownEditingTests: XCTestCase {
    func testBoldPreservesUnicodeAndSelectionAndTogglesOff() {
        let body = "👩🏿‍💻 Café\n\nÀ"
        let initial = (body as NSString).range(of: "Café")
        let applied = MarkdownAction.bold.edit(in: body, selection: initial)
        let formatted = applied.applying(to: body)
        XCTAssertEqual(formatted, "👩🏿‍💻 **Café**\n\nÀ")
        XCTAssertEqual((formatted as NSString).substring(with: applied.selection), "Café")
        let reverted = MarkdownAction.bold.edit(in: formatted, selection: applied.selection)
        XCTAssertEqual(reverted.applying(to: formatted), body)
        XCTAssertEqual(reverted.selection, initial)
    }

    func testEmptyInlineSelectionLeavesCaretInside() {
        let edit = MarkdownAction.wikilink.edit(in: "text", selection: NSRange(location: 2, length: 0))
        XCTAssertEqual(edit.applying(to: "text"), "te[[]]xt")
        XCTAssertEqual(edit.selection, NSRange(location: 4, length: 0))
    }

    func testLinkEscapesReservedLabelAndSelectsDestination() {
        let text = "A [day]"
        let edit = MarkdownAction.link.edit(in: text, selection: NSRange(location: 0, length: 7))
        let result = edit.applying(to: text)
        XCTAssertEqual(result, #"[A \[day\]](https://)"#)
        XCTAssertEqual((result as NSString).substring(with: edit.selection), "https://")
    }

    func testHeadingOnlyReplacesPrefixOnCurrentParagraph() {
        let text = "# A\r\n### Title\r\nNormal"
        let edit = MarkdownAction.heading2.edit(in: text, selection: NSRange(location: 10, length: 0))
        XCTAssertEqual(edit.applying(to: text), "# A\r\n## Title\r\nNormal")
        XCTAssertEqual(edit.selection.location, 9)
    }

    func testMultilineListKeepsCRLFAndExcludesFollowingParagraph() {
        let text = "April\r\nMay\r\nJune"
        let edit = MarkdownAction.orderedList.edit(in: text, selection: NSRange(location: 0, length: 12))
        XCTAssertEqual(edit.applying(to: text), "1. April\r\n2. May\r\nJune")
    }

    func testTaskOnlyReplacesOneMarker() throws {
        let text = "---\r\ntype: Note\r\n---\r\n  - [X] First\r\n- [ ] Second"
        let index = (text as NSString).range(of: "[X]").location
        let edit = try XCTUnwrap(MarkdownEdit.toggleTask(in: text, at: index))
        XCTAssertEqual(edit.applying(to: text), text.replacingOccurrences(of: "[X]", with: "[ ]"))
        XCTAssertEqual(edit.range.length, 1)
        XCTAssertNil(MarkdownEdit.toggleTask(in: text, at: 1))
        XCTAssertNil(MarkdownEdit.toggleTask(in: text, at: index + 7))
    }

    func testIndentRoundTripPreservesCheckedTask() {
        let text = "   - [x] review"
        let range = NSRange(location: 8, length: 2)
        let added = MarkdownAction.indent.edit(in: text, selection: range)
        let indented = added.applying(to: text)
        XCTAssertEqual(indented, "     - [x] review")
        let removed = MarkdownAction.outdent.edit(in: indented, selection: added.selection)
        XCTAssertEqual(removed.applying(to: indented), text)
    }

    func testCodeBlockUsesLongerFenceWhenSelectionContainsBackticks() {
        let text = "a\n```\nb"
        let edit = MarkdownAction.codeBlock.edit(in: text, selection: NSRange(location: 0, length: 7))
        XCTAssertEqual(edit.applying(to: text), "````text\na\n```\nb\n````")
    }

    func testCompletionWorksAtStartOfTextBlockAndAvoidsURLsAndCode() {
        let source = "intro\n/head"
        let trigger = MarkdownEdit.slash(in: source, at: (source as NSString).length)
        XCTAssertEqual(trigger?.query, "head")
        XCTAssertEqual(trigger?.range, NSRange(location: 6, length: 5))
        XCTAssertNil(MarkdownEdit.slash(in: "https://sample", at: 14))
        XCTAssertNil(MarkdownEdit.slash(in: "```text\n/tab", at: 12))
    }

    func testCommittedSlashReplacesOnlyQueryAndPreservesSuffix() throws {
        let source = "intro\n/h2After"
        let trigger = try XCTUnwrap(MarkdownEdit.slash(in: source, at: 9))
        let edit = MarkdownAction.heading2.slashEdit(in: source, range: trigger.range)
        XCTAssertEqual(edit.applying(to: source), "intro\n## After")
        XCTAssertEqual(edit.selection.location, 9)
    }

    func testLinkAndTaskTargetsExcludeFencedExamples() {
        let body = "## Day\n[[journal/date|Today]] and [site](https://ex.org)\n```\n- [ ] literal\n```"
        let runs = MarkdownSyntax.tokens(in: body)
        XCTAssertEqual(runs.compactMap(\.target), ["journal/date", "https://ex.org"])
        XCTAssertTrue(runs.contains { $0.kind == .heading(2) })
        XCTAssertFalse(runs.contains { $0.kind == .task(false) })
    }

    func testInlineCodeAndEscapedMarkupRemainLiteral() {
        let text = "`[[sample]]` and \\[[ignored]] and [x](https://ex.org/a_(b))"
        XCTAssertEqual(MarkdownSyntax.tokens(in: text).compactMap(\.target), ["https://ex.org/a_(b)"])
    }
}
