import XCTest
@testable import TolariaCore

final class MarkdownCalloutTests: XCTestCase {
    func testReadingHidesTheMarkerButPreservesSourceAndInlineOffsets() throws {
        let source = "# 🌊\r\n\r\n> [!TIP] Pack **light**\r\n> Extra line"
        let rows = ReadingDocument(source: source).rows
        let tip = try XCTUnwrap(rows.first { $0.callout != nil })
        XCTAssertEqual(tip.callout?.tone, .tip)
        XCTAssertEqual(tip.text, "Pack **light**")
        XCTAssertEqual(tip.start, (source as NSString).range(of: "Pack").location)
        XCTAssertEqual(rows.last?.text, "Extra line")
        XCTAssertEqual(NoteOutline(source).blocks.map(\.title), ["🌊", "Pack light", "Extra line"])
    }

    func testToneChangeOnlyReplacesTheMarkerAndRejectsStaleText() throws {
        let text = "🍃\r\n> [!Note] A test\r\n> Body\n> [!TIP] Another"
        let caret = (text as NSString).range(of: "test").location
        let command = try XCTUnwrap(MarkdownCallout.at(caret, in: text, tokens: MarkdownSyntax.tokens(in: text)))
        let edit = try XCTUnwrap(command.changing(to: .warning, in: text))
        XCTAssertEqual(edit.applying(to: text), "🍃\r\n> [!WARNING] A test\r\n> Body\n> [!TIP] Another")
        XCTAssertNil(command.changing(to: .note, in: text))
        XCTAssertNil(command.changing(to: .warning, in: "x" + text))
    }

    func testQuotesCodeFoldedMarkersAndUnknownTypesRemainLiteral() {
        let text = "> Regular quote\n> [!tip]- Fold\n> [!plugin] Custom\n~~~md\n> [!tip] code\n~~~"
        XCTAssertTrue(ReadingDocument(source: text).rows.allSatisfy { $0.callout == nil })
        let position = (text as NSString).range(of: "code").location
        XCTAssertNil(MarkdownCallout.at(position, in: text, tokens: MarkdownSyntax.tokens(in: text)))
    }

    func testInlineAndReferenceLinksKeepTheirLabels() {
        for suffix in ["(https://example.com)", "[reference]", "suffix"] {
            let text = "> [!TIP]" + suffix
            let row = ReadingDocument(source: text).rows.first
            XCTAssertNil(row?.callout)
            XCTAssertEqual(row?.text, "[!TIP]" + suffix)
            XCTAssertNil(MarkdownCallout.at(2, in: text, tokens: MarkdownSyntax.tokens(in: text)))
        }
    }

    func testAllFiveStudioStylesSupportUpperAndLowercaseAndAnEmptyTitle() {
        for tone in MarkdownCallout.Tone.allCases {
            let source = "> [!\(tone.rawValue)]"
            let row = ReadingDocument(source: source).rows.first
            XCTAssertEqual(row?.callout?.tone, tone)
            XCTAssertEqual(row?.text, "")
        }
    }
}
