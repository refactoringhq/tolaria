import XCTest
@testable import TolariaCore

final class DecorationSelectionTests: XCTestCase {
    private let marks: [(MarkdownAction, String)] = [(.strikethrough, "~~"), (.highlight, "==")]

    func testMiddleWordRetainsSelectionAndUnstyledWhitespace() {
        for (action, mark) in marks {
            let input = mark + "red green blue" + mark
            let expected = mark + "red" + mark + " green " + mark + "blue" + mark
            check(input, select: "green", action: action, expected: expected, active: [])
        }
    }

    func testToolbarReflectsTheIntersectionIncludingWholeAndMixedRuns() {
        for (action, mark) in marks {
            let phrase = mark + "one" + mark + " " + mark + "two" + mark
            let range = NSRange(location: 0, length: phrase.utf16.count)
            XCTAssertEqual(active(phrase, range), [action])
            check(phrase, select: phrase, action: action, expected: "one two", active: [])
            let partial = mark + "one" + mark + " two"
            check(partial, select: partial, action: action, expected: mark + "one two" + mark, active: [action])
        }
    }

    func testAddingOneDecorationInsideAnotherKeepsBoth() {
        check("**red green blue**", select: "green", action: .highlight,
              expected: "**red ==green== blue**", active: [.bold, .highlight])
        check("==red green blue==", select: "green", action: .strikethrough,
              expected: "==red ~~green~~ blue==", active: [.highlight, .strikethrough])
        check("~~red green blue~~", select: "green", action: .italic,
              expected: "~~red *green* blue~~", active: [.italic, .strikethrough])
        check("==red **green** blue==", select: "green", action: .bold,
              expected: "==red green blue==", active: [.highlight])
    }

    func testMultiParagraphFormattingLeavesBlocksAndTargetsIntact() {
        let input = "# Red\r\n- Green [label](docs/file.md)\r\n\r\nBlue `a=b`"
        let expected = "# ==Red==\r\n- ==Green== [label](docs/file.md)\r\n\r\n==Blue== `a=b`"
        check(input, select: input, action: .highlight, expected: expected,
              active: [.heading1, .bulletList, .highlight])
    }

    func testRemovingASubwordAndRetainingCombinedCharacters() {
        for (action, mark) in marks {
            let word = "a👩🏽‍💻e\u{301}"
            let result = mark + "a" + mark + "👩🏽‍💻" + mark + "e\u{301}" + mark
            check(mark + word + mark, select: "👩🏽‍💻", action: action, expected: result, active: [])
        }
    }

    func testRemovalOfTheGapBetweenEqualRunsJoinsTheirContents() throws {
        for (_, mark) in marks {
            let input = mark + "red" + mark + " green " + mark + "blue" + mark
            let search = NoteTextSearch(input, query: " green ", rich: true)
            let edit = try XCTUnwrap(search.replacement(in: input, at: 0, value: ""))
            XCTAssertEqual(edit.applying(to: input), mark + "redblue" + mark)
        }
    }

    func testReadingAndFindHideOnlyBalancedMarkers() throws {
        for input in ["**red ==green== blue**", "==red ~~green~~ blue==", "~~red *green* blue~~"] {
            XCTAssertEqual(ReadingInline.parse(input).map(\.label).joined(), "red green blue")
            let search = NoteTextSearch(input, query: "red green blue", rich: true)
            let edit = try XCTUnwrap(search.replacement(in: input, at: 0, value: ""))
            XCTAssertEqual(edit.applying(to: input), "")
        }
    }

    private func check(
        _ input: String, select word: String, action: MarkdownAction,
        expected: String, active expectedActions: Set<MarkdownAction>
    ) {
        let selection = (input as NSString).range(of: word)
        let edit = action.edit(in: input, selection: selection)
        let actual = edit.applying(to: input)
        XCTAssertEqual(Data(actual.utf8), Data(expected.utf8), actual)
        if word == "green" || word == "👩🏽‍💻" {
            XCTAssertEqual(edit.selection, (actual as NSString).range(of: word))
        }
        XCTAssertEqual(active(actual, edit.selection), expectedActions, actual)
    }

    private func active(_ input: String, _ range: NSRange) -> Set<MarkdownAction> {
        MarkdownAction.active(in: MarkdownSelection(range, in: input), tokens: MarkdownSyntax.tokens(in: input))
    }
}
