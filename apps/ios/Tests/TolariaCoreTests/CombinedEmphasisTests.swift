import PDFKit
import XCTest
@testable import TolariaCore

final class CombinedEmphasisTests: XCTestCase {
    func testStyleTogglesAreIndependentForTheSameSelection() {
        check("**", toggling: .italic, expected: "***")
        check("*", toggling: .bold, expected: "***")
        check("***", toggling: .italic, expected: "**")
        check("***", toggling: .bold, expected: "*")
    }

    private func check(_ start: String, toggling action: MarkdownAction, expected result: String) {
        let word = "Café 👩🏽‍💻"
        let text = "🍎 " + start + word + start + " and more"
        let selection = (text as NSString).range(of: word)
        let edit = action.edit(in: text, selection: selection)
        let updated = edit.applying(to: text)
        XCTAssertEqual(updated, "🍎 " + result + word + result + " and more")
        XCTAssertEqual(edit.selection, (updated as NSString).range(of: word))
        let reverse = action.edit(in: updated, selection: edit.selection)
        XCTAssertEqual(reverse.applying(to: updated), text)
        XCTAssertEqual(reverse.selection, selection)
    }

    func testSelectingTheCompleteStyledRunTogglesOnlyTheRequestedTrait() {
        for marker in ["*", "**", "***"] {
            let text = marker + "Desk" + marker
            let range = NSRange(location: 0, length: text.utf16.count)
            let selection = MarkdownSelection(range, in: text)
            let active = MarkdownAction.active(in: selection, tokens: MarkdownSyntax.tokens(in: text))
            XCTAssertEqual(active.contains(.bold), marker != "*")
            XCTAssertEqual(active.contains(.italic), marker != "**")
            for action in [MarkdownAction.bold, .italic] {
                let edit = action.edit(in: text, selection: range)
                let updated = edit.applying(to: text)
                let width = marker.count ^ (action == .bold ? 2 : 1)
                let next = String(repeating: "*", count: width)
                XCTAssertEqual(updated, next + "Desk" + next)
                XCTAssertEqual(edit.selection, (updated as NSString).range(of: "Desk"))
            }
        }
    }

    func testLiteralTripleMarkersAroundProseRemainVisible() {
        for text in ["Use *** for a divider and *** for another", "A *** bad***", "B ***bad ***"] {
            XCTAssertEqual(ReadingInline.parse(text).map(\.label).joined(), text)
            let marks = NoteTextSearch(text, query: "***", rich: true)
            XCTAssertEqual(marks.ranges.count, 2)
        }
    }

    func testApplyingStylePreservesSurroundingSpacesAndLiteralDividers() {
        let text = "Use *** for a divider and *** for another"
        let selection = (text as NSString).range(of: " for a divider and ")
        for action in [MarkdownAction.bold, .italic] {
            let edit = action.edit(in: text, selection: selection)
            let result = edit.applying(to: text)
            let marker = action == .bold ? "**" : "*"
            XCTAssertEqual(result, "Use *** " + marker + "for a divider and" + marker + " *** for another")
            XCTAssertEqual(edit.selection, (result as NSString).range(of: "for a divider and"))
        }
    }

    func testApplyingBothBeforeTypingLeavesThreeMarkersOnEachSide() {
        for first in [MarkdownAction.bold, .italic] {
            let second: MarkdownAction = first == .bold ? .italic : .bold
            let initial = first.edit(in: "", selection: NSRange())
            let combined = second.edit(in: initial.replacement, selection: initial.selection)
            let text = combined.applying(to: initial.replacement)
            XCTAssertEqual(text, "******")
            XCTAssertEqual(combined.selection, NSRange(location: 3, length: 0))
            let undo = second.edit(in: text, selection: combined.selection)
            XCTAssertEqual(undo.applying(to: text), initial.replacement)
            XCTAssertEqual(undo.selection, initial.selection)
        }
    }

    func testReadingAndToolbarShareOneSpanWithBothTraits() {
        let text = "A ***word***."
        let word = (text as NSString).range(of: "word")
        let tokens = MarkdownSyntax.tokens(in: text)
        XCTAssertEqual(tokens.map(\.content), [word])
        let marks = MarkdownAction.active(in: MarkdownSelection(word, in: text), tokens: tokens)
        XCTAssertEqual(marks, [.bold, .italic])
        XCTAssertEqual(ReadingInline.parse(text).map(\.label), ["A ", "word", "."])
        for action in marks {
            let caret = NSRange(location: NSMaxRange(word), length: 0)
            let edit = action.edit(in: text, selection: caret)
            XCTAssertEqual(edit.applying(to: text), text)
            XCTAssertEqual(edit.selection.location, NSMaxRange(word) + 3)
        }
    }

    func testFindCanSpanCombinedTextWithoutLeavingStrayStars() throws {
        let text = "A ***word*** here"
        let found = NoteTextSearch(text, query: "A word", rich: true)
        let edit = try XCTUnwrap(found.replacement(in: text, at: nil, value: "Something"))
        XCTAssertEqual(edit.applying(to: text), "Something here")
        let word = NoteTextSearch(text, query: "word", rich: true)
        let removed = try XCTUnwrap(word.replacement(in: text, at: nil, value: ""))
        XCTAssertEqual(removed.applying(to: text), "A  here")
    }

    func testCombinedStyleKeepsMarkdownInCodeAndSourceMode() {
        let text = "\u{60}***literal***\u{60}"
        XCTAssertEqual(ReadingInline.parse(text).map(\.label), ["***literal***"])
        let raw = MarkdownAction.italic.edit(in: "**Text**", selection: NSRange(location: 2, length: 4),
                                            sourceMode: true)
        XCTAssertEqual(raw.applying(to: "**Text**"), "***Text***")
        XCTAssertEqual(raw.selection, NSRange(location: 8, length: 0))
    }

    func testExportUsesOneFormattedRunAndNoVisibleMarkers() throws {
        let export = NoteExport(path: "Plan.md", source: "Try ***both*** together.", format: .pdf)
        let document = try XCTUnwrap(PDFDocument(data: export.render()))
        let text = try XCTUnwrap(document.string)
        XCTAssertEqual(text.components(separatedBy: .newlines).first, "Try both together.")
        XCTAssertFalse(text.contains("*"))
    }
}
