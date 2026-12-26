import PDFKit
import XCTest
@testable import TolariaCore

final class EmphasisSelectionTests: XCTestCase {
    func testRemovingBoldFromAMiddleWordSplitsTheRunAndRetainsTheSelection() {
        check("**red green blue**", selected: "green", action: .bold, expected: ("**red** green **blue**", "green"),
              active: [])
        check("**red green blue**", selected: "red", action: .bold, expected: ("red **green blue**", "red"),
              active: [])
        check("**red green blue**", selected: "blue", action: .bold, expected: ("**red green** blue", "blue"),
              active: [])
    }

    func testTogglingOnlyOneTraitWithinCombinedEmphasis() {
        check("***red green blue***", selected: "green", action: .bold, expected: ("***red** green **blue***", "green"),
              active: [.italic])
        check("**red green blue**", selected: "green", action: .italic, expected: ("**red *green* blue**", "green"),
              active: [.bold, .italic])
        check("*red green blue*", selected: "green", action: .bold, expected: ("*red **green** blue*", "green"),
              active: [.bold, .italic])
    }

    func testSelectionCrossingAMarkerKeepsTheOriginalAndAddedStyles() {
        check("**red green** blue", selected: "green** blue", action: .italic,
              expected: ("**red** ***green*** *blue*", "green*** *blue"),
              active: [.italic])
        check("red *green blue*", selected: "red *green", action: .bold,
              expected: ("**red** ***green*** *blue*", "red** ***green"),
              active: [.bold])
        check("**red green** blue", selected: "green** blue", action: .bold,
              expected: ("**red green blue**", "green blue"),
              active: [.bold])
    }

    func testTogglingAcrossSeveralRunsUsesTheVisibleContent() {
        check("**red** ***green*** *blue*", selected: "green*** *blue", action: .italic,
              expected: ("**red** **green** blue", "green** blue"),
              active: [])
        check("**red *green* blue**", selected: "red *green* blue", action: .bold,
              expected: ("red *green* blue", "red *green* blue"),
              active: [])
    }

    func testRemovingInnerEmphasisPreservesOuterBold() {
        check("**red *green* blue**", selected: "green", action: .italic,
              expected: ("**red green blue**", "green"),
              active: [.bold])
    }

    func testIntrawordAndUnicodeSelectionsPreserveSurroundingBytes() {
        check("**waterfall**", selected: "ter", action: .italic, expected: ("**wa*ter*fall**", "ter"),
              active: [.bold, .italic])
        check("**waterfall**", selected: "ter", action: .bold, expected: ("**wa**ter**fall**", "ter"),
              active: [])
        check("**red 👩🏽‍💻 blue**", selected: " 👩🏽‍💻 ", action: .italic,
              expected: ("**red *👩🏽‍💻* blue**", "👩🏽‍💻"),
              active: [.bold, .italic])
    }

    func testReadingSearchAndExportUseTheSameNestedTraits() throws {
        for source in ["**red *green* blue**", "*red **green** blue*"] {
            let outer: ReadingInline.Style = source.hasPrefix("**") ? .bold : .italic
            let pieces = ReadingInline.parse(source)
            XCTAssertEqual(pieces.map(\.label), ["red ", "green", " blue"])
            XCTAssertEqual(pieces.map(\.style), [outer, .boldItalic, outer])
            XCTAssertEqual(NoteTextSearch(source, query: "red green blue", rich: true).ranges.count, 1)
            let export = NoteExport(path: "Plan.md", source: source, format: .pdf)
            let document = try XCTUnwrap(PDFDocument(data: export.render()))
            XCTAssertEqual(document.string?.components(separatedBy: .newlines).first, "red green blue")
        }
    }

    func testLiteralAndProtectedMarkersAreNeverConsumed() {
        for source in ["\\**a *b* c**", "`**a *b* c**`", "[**a *b* c**](Target)"] {
            let marks = MarkdownSyntax.tokens(in: source)
            XCTAssertFalse(marks.contains { $0.kind == .boldItalic }, source)
        }
    }

    func testProtectedSyntaxAndStructuralPrefixesStayOutsideFormatting() {
        let input = "- [ ] **red** green\r\n- [x] blue `a*b` [the page](File.md)"
        let output = "- [ ] ***red** green*\r\n- [x] *blue* `a*b` [the page](File.md)"
        let entire = NSRange(location: 0, length: input.utf16.count)
        let change = MarkdownAction.italic.edit(in: input, selection: entire)
        XCTAssertEqual(change.applying(to: input), output)
    }

    func testNestedEditsOutsideAnInnerRunRetainBothInnerTraits() {
        check("**red *green* blue**", selected: "blue", action: .bold,
              expected: ("**red *green*** blue", "blue"), active: [])
        check("**red *green* blue**", selected: "red", action: .bold,
              expected: ("red ***green* blue**", "red"), active: [])
    }

    func testFindCanRemoveOrReplaceNestedPhrasesWithoutLeavingMarkers() throws {
        for text in ["**red *green* blue**", "*red **green** blue*"] {
            let search = NoteTextSearch(text, query: "red green blue", rich: true)
            let deletion = try XCTUnwrap(search.replacement(in: text, at: nil, value: ""))
            XCTAssertEqual(deletion.applying(to: text), "")
            let replacement = try XCTUnwrap(search.replacement(in: text, at: nil, value: "sea"))
            XCTAssertEqual(ReadingInline.parse(replacement.applying(to: text)).map(\.label).joined(), "sea")
        }
    }

    func testAdjacentTraitsInsideAWordParseBackToThreeDistinctRuns() {
        let input = "**wa*ter*fall**"
        let range = (input as NSString).range(of: "ter")
        let updated = MarkdownAction.bold.edit(in: input, selection: range)
        let text = updated.applying(to: input)
        let parts = ReadingInline.parse(text)
        XCTAssertEqual(parts.map(\.label), ["wa", "ter", "fall"])
        XCTAssertEqual(parts.map(\.style), [.bold, .italic, .bold])
        XCTAssertEqual(MarkdownAction.bold.edit(in: text, selection: updated.selection).applying(to: text), input)
    }

    func testCrossingPartOfAWrappedWordKeepsItsPrefixAndSuffix() {
        let text = "**red green** blue"
        let selection = (text as NSString).range(of: "een** bl")
        let edit = MarkdownAction.italic.edit(in: text, selection: selection)
        let output = edit.applying(to: text)
        let runs = ReadingInline.parse(output)
        XCTAssertEqual(runs.map(\.label).joined(), "red green blue")
        XCTAssertEqual(runs.first { $0.label == "een" }?.style, .boldItalic)
        XCTAssertEqual(runs.first { $0.label == "bl" }?.style, .italic)
    }

    func testGlyphsContainingAnAsteriskAreNeverConsumedAsMarkers() {
        let text = "**a*️⃣b***"
        let range = (text as NSString).range(of: "b")
        let formatted = MarkdownAction.bold.edit(in: text, selection: range).applying(to: text)
        XCTAssertTrue(formatted.contains("*️⃣"))
        XCTAssertTrue(ReadingInline.parse(text).map(\.label).joined().contains("*️⃣"))
    }

    func testFormattingUpToTheMiddleOfALinkDoesNotChangeTheLabelOrDestination() {
        let input = "**red** [green](folder/file.md)"
        for end in ["gre", "folder"] {
            let start = (input as NSString).range(of: "red")
            let range = NSUnionRange(start, (input as NSString).range(of: end))
            let edit = MarkdownAction.italic.edit(in: input, selection: range)
            XCTAssertEqual(edit.applying(to: input), "***red*** [green](folder/file.md)")
        }
    }

    func testRichFindDeletesNestedDelimitersAtTheEdgesOfASelection() throws {
        for text in ["***red** green*", "**red *green***", "***red* *green***"] {
            let search = NoteTextSearch(text, query: "red green", rich: true)
            let edit = try XCTUnwrap(search.replacement(in: text, at: nil, value: ""))
            XCTAssertEqual(edit.applying(to: text), "", text)
        }
    }

    func testLiteralOperatorsAndKeycapsRemainVisibleAroundTheSelection() {
        for input in ["Key *️⃣ and *️⃣ here", "2 * 3 * 4"] {
            let range = NSRange(location: 0, length: input.utf16.count)
            let changed = MarkdownAction.bold.edit(in: input, selection: range).applying(to: input)
            XCTAssertEqual(ReadingInline.parse(changed).map(\.label).joined(), input)
        }
    }

    func testEscapedStarIsNotAnOpeningMarker() {
        let source = #"**a \*b* c**"#
        let selection = (source as NSString).range(of: "b")
        let updated = MarkdownAction.italic.edit(in: source, selection: selection)
        XCTAssertTrue(updated.applying(to: source).contains(#"\*"#))
        XCTAssertTrue(ReadingInline.parse(source).map(\.label).joined().contains(#"\*"#))
    }

    func testDeletingAPrefixLeavesWhitespaceOutsideTheSurvivingStyle() throws {
        let text = "***red** green **blue***"
        let found = NoteTextSearch(text, query: "red green", rich: true)
        let removal = try XCTUnwrap(found.replacement(in: text, at: 0, value: ""))
        let newText = removal.applying(to: text)
        XCTAssertEqual(ReadingInline.parse(newText).map(\.label).joined(), " blue")
        XCTAssertEqual(ReadingInline.parse(newText).last?.style, .boldItalic)
    }

    private func check(
        _ input: String, selected: String, action: MarkdownAction, expected: (String, String),
        active: Set<MarkdownAction>
    ) {
        let start = "🪸 Café\r\n"
        let end = "\r\n\r\nLeave **this** alone."
        let source = start + input + end
        let range = (source as NSString).range(of: selected)
        let edit = action.edit(in: source, selection: range)
        let result = edit.applying(to: source)
        XCTAssertEqual(Data(result.utf8), Data((start + expected.0 + end).utf8), result)
        XCTAssertEqual(edit.selection, (result as NSString).range(of: expected.1), result)
        let current = MarkdownSelection(edit.selection, in: result)
        XCTAssertEqual(MarkdownAction.active(in: current, tokens: MarkdownSyntax.tokens(in: result)), active, result)
    }
}
