import XCTest
@testable import TolariaCore

final class DecorationReplacementTests: XCTestCase {
    func testShiftWhitespaceOutsideAllOpeningAndClosingMarkers() throws {
        for (start, end) in [("==**", "**=="), ("~~==*", "*==~~"), ("**==", "==**")] {
            let input = start + "red green" + end
            try remove("red", in: input, expected: " " + start + "green" + end)
            try remove("green", in: input, expected: start + "red" + end + " ")
        }
    }

    func testShiftThroughTheRetainedPartOfAnInnerRun() throws {
        try remove("red green", in: "==red **green blue**==", expected: " ==**blue**==")
        try remove("green blue", in: "==**red green** blue==", expected: "==**red**== ")
        try remove("red", in: "==**red green** blue==", expected: " ==**green** blue==")
        try remove("blue", in: "==red **green blue**==", expected: "==red **green**== ")
    }

    func testShiftStopsInsideAnUnrelatedOuterRun() throws {
        try remove("green", in: "==red **green blue**==", expected: "==red  **blue**==")
        try remove("green", in: "==**red green** blue==", expected: "==**red**  blue==")
        try remove("green", in: "~~red ==green== blue~~", expected: "~~red  blue~~")
    }

    func testDecorationsRetainBothStylesInReading() throws {
        let input = "==red **~~green~~** blue=="
        let fragments = ReadingInline.parse(input)
        XCTAssertEqual(fragments.map(\.label), ["red ", "green", " blue"])
        let middle = try XCTUnwrap(fragments.first { $0.label == "green" })
        XCTAssertEqual(middle.style, .bold)
        XCTAssertEqual(middle.decorations, [.strike, .highlight])
    }

    func testDeletingOnlyWordInSpacedStrikeCannotCreateAFence() throws {
        for phrase in ["~~red ~~", "~~ red~~", "~~ red ~~", "~~**red** ~~"] {
            let spaces = String(phrase.filter(\.isWhitespace))
            try remove("red", in: phrase + "\nnext", expected: spaces + "\nnext")
        }
    }

    func testRemovingEveryWordKeepsOneCopyOfInterveningSpaces() throws {
        for input in ["~~red blue~~", "==**red blue**==", "**red ==blue==**", "==red blue=="] {
            let search = NoteTextSearch(input, query: "red|blue", regex: true, rich: true)
            let edit = try XCTUnwrap(search.replacement(in: input, at: nil, value: ""))
            XCTAssertEqual(edit.applying(to: input), " ", input)
        }
    }

    func testReplacingAcrossNestedStartKeepsRetainedOpenersWithTheNextWord() throws {
        let input = "red ==**green blue**=="
        let search = NoteTextSearch(input, query: "red green", rich: true)
        let edit = try XCTUnwrap(search.replacement(in: input, at: 0, value: "cyan"))
        XCTAssertEqual(edit.applying(to: input), "cyan ==**blue**==")
    }

    private func remove(_ word: String, in source: String, expected: String) throws {
        let search = NoteTextSearch(source, query: word, rich: true)
        for index in [0, nil] {
            let edit = try XCTUnwrap(search.replacement(in: source, at: index, value: ""))
            let result = edit.applying(to: source)
            XCTAssertEqual(result, expected, source)
            let plain = ReadingInline.parse(source).map(\.label).joined()
            let visible = ReadingInline.parse(result).map(\.label).joined()
            XCTAssertEqual(visible, plain.replacingOccurrences(of: word, with: ""), result)
        }
    }
}
