import XCTest
@testable import TolariaCore

final class ReadingInlineTests: XCTestCase {
    func testMarksAndLinksUseVisibleLabelsAndOriginalDestinations() {
        let text = "**b** *i* ~~s~~ ==h== [[Notes/Work|Work]] [link](<File Name.pdf> \"title\")"
        let fragments = ReadingInline.parse(text)
        XCTAssertEqual(fragments.map(\.label).joined(), "b i s h Work link")
        XCTAssertEqual(fragments.compactMap(\.destination), ["Notes/Work", "File Name.pdf"])
        XCTAssertEqual(fragments.filter { $0.style != .plain }.map(\.style),
                       [.bold, .italic, .strike, .highlight, .link, .link])
    }

    func testInlineAndDisplayEquationsEditOnlyChosenContent() throws {
        let prefix = "\u{FEFF}---\r\ntype: Note\r\n---\r\n"
        let body = "- [ ] 🥨 $a+b$ and $a+b$\r\n$$z^2$$"
        let snapshot = prefix + body
        let reading = ReadingDocument(source: snapshot)
        let equations = reading.rows.flatMap(\.inline).compactMap(\.equation)
        XCTAssertEqual(equations.map(\.display), [false, false, true])
        let second = try XCTUnwrap(equations.dropFirst().first)
        let edit = try XCTUnwrap(reading.replace(second, with: "x^2"))
        XCTAssertEqual(edit.applied(to: snapshot, writable: true),
                       prefix + "- [ ] 🥨 $a+b$ and $x^2$\r\n$$z^2$$")
        XCTAssertNil(reading.replace(second, with: ""))
        XCTAssertNil(reading.replace(second, with: "bad$break"))
        XCTAssertNil(reading.replace(second, with: "bad\nbreak"))
        let display = try XCTUnwrap(equations.last)
        let editDisplay = try XCTUnwrap(reading.replace(display, with: "x+y"))
        XCTAssertEqual(editDisplay.applied(to: snapshot, writable: true),
                       prefix + body.replacingOccurrences(of: "$$z^2$$", with: "$$x+y$$"))
    }

    func testLiteralCodeAndEscapedDelimitersStayInert() {
        let text = "`![](private.png) $math$ [[Secret]]` \\$10 and $20 for lunch"
        let tokens = ReadingInline.parse(text)
        XCTAssertEqual(tokens.first?.style, .code)
        XCTAssertTrue(tokens.compactMap(\.image).isEmpty)
        XCTAssertTrue(tokens.compactMap(\.equation).isEmpty)
        XCTAssertTrue(tokens.compactMap(\.destination).isEmpty)
    }
}
