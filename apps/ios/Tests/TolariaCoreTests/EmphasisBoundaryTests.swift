import XCTest
@testable import TolariaCore

final class EmphasisBoundaryTests: XCTestCase {
    func testLiteralPunctuationNeverLeavesUnreadableFormattingMarkers() {
        for input in ["a*b", #"a\b"#, #"\*literal\*"#, "👩🏽‍💻 *️⃣ star"] {
            let selected = input.contains("literal") ? "literal" : input
            let range = (input as NSString).range(of: selected)
            let edit = MarkdownAction.bold.edit(in: input, selection: range)
            let result = edit.applying(to: input)
            let original = ReadingInline.parse(input).map(\.label).joined()
            let rendered = ReadingInline.parse(result).map(\.label).joined()
            XCTAssertEqual(Data(rendered.utf8), Data(original.utf8), result)
            if result == input { XCTAssertEqual(edit.selection, range) }
        }
    }

    func testRemovingAWordKeepsRemainingEmphasisReadable() throws {
        for input in ["**red green**", "*red green*", "***red green***"] {
            try remove("red", in: input, expected: " green")
            try remove("green", in: input, expected: "red ")
        }
        try remove("red", in: "**one *red green* two**", expected: "one  green two")
        try remove("green", in: "*one **red green** two*", expected: "one red  two")
    }

    func testRemovingTheGapBetweenMatchingRunsJoinsTheirContents() throws {
        for input in ["***red** green **blue***", "**red** green **blue**"] {
            try remove(" green ", in: input, expected: "redblue")
            let find = NoteTextSearch(input, query: "red green ", rich: true)
            let edit = try XCTUnwrap(find.replacement(in: input, at: 0, value: "sea"))
            let result = edit.applying(to: input)
            XCTAssertEqual(ReadingInline.parse(result).map(\.label).joined(), "seablue", result)
        }
    }

    func testSelectionsMayNotRewriteImagePathsOrMathSource() {
        for object in ["![](folder/pic.png)", "[![](x.jpg) title](folder/doc.md)", "$x+y$"] {
            let input = "Start " + object
            let expected = "**Start** " + object
            for length in [input.utf16.count, input.utf16.count - 2] {
                let edit = MarkdownAction.bold.edit(in: input, selection: NSRange(location: 0, length: length))
                XCTAssertEqual(edit.applying(to: input), expected)
            }
        }
    }

    func testTablesAndDisplayEquationsKeepTheirOriginalSourceDuringBulkFormatting() {
        for object in ["| A | B |\n| --- | --- |\n| **one** | two |", "$$\nx*y*z\n$$"] {
            let input = "Start\n\n" + object + "\n\nEnd"
            let all = NSRange(location: 0, length: input.utf16.count)
            let edit = MarkdownAction.italic.edit(in: input, selection: all)
            XCTAssertEqual(edit.applying(to: input), "*Start*\n\n" + object + "\n\n*End*")
        }
    }

    private func remove(_ word: String, in source: String, expected: String) throws {
        let find = NoteTextSearch(source, query: word, rich: true)
        let removed = try XCTUnwrap(find.replacement(in: source, at: 0, value: ""))
        let text = removed.applying(to: source)
        XCTAssertEqual(ReadingInline.parse(text).map(\.label).joined(), expected, text)
    }
}
