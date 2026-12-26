import Foundation
import XCTest
@testable import TolariaCore

final class WhiteboardTests: XCTestCase {
    private let textRecord = """
    {"id":"shape:note","typeName":"shape","type":"text","x":1.2300,"y":25,"rotation":0.2,
    "props":{"text":"Hello","w":320,"color":"blue","other":{"one":true}}}
    """

    func testBoardPickerAndDimensionsKeepFenceStyleOtherMetadataAndLiteralBytes() throws {
        let marker = "  ~~~TLDRAW id='key'  title=\"A width=3\" width=700 height='520' flag=true"
        let text = "# 🍓\r\n" + marker + "\r\n  {  }\r\n  ~~~\r\n\r\n```tldraw id='key'\n{}\n```"
        let blocks = MarkdownBlocks(text)
        XCTAssertEqual(blocks.sources.map(\.kind), [.whiteboard, .whiteboard])
        var first = try XCTUnwrap(blocks.sources.first)
        XCTAssertNil(blocks.edit(first, in: text))
        XCTAssertEqual(first.boardAttribute(.width), "700")
        first.setBoardAttribute(.width, to: "80%")
        first.setBoardAttribute(.height, to: "720")
        first.setBoardAttribute(.width, to: "broken\ninfo")
        let expected = text.replacingOccurrences(of: "width=700 height='520'", with: "width=80% height='720'")
        XCTAssertEqual(blocks.edit(first, in: text)?.applying(to: text), expected)
        XCTAssertNil(blocks.edit(first, in: text + " "))
    }

    func testLegacyTextEditingKeepsOriginalNumericSpellingAndForeignFields() throws {
        let original = #"{"schema":{"extra":2e+3},"store":{"key":\#(textRecord),"keep":{"num":1.00200}}}"#
        let board = try XCTUnwrap(WhiteboardSnapshot(original))
        XCTAssertEqual(board.textShapes.first?.text, "Hello")
        let edited = try XCTUnwrap(board.updating("shape:note", text: "🍎, {x} \"ok\"\nPart 2"))
        XCTAssertTrue(edited.contains(#""x":1.2300,"y":25,"rotation":0.2"#))
        XCTAssertTrue(edited.contains(#""keep":{"num":1.00200}"#))
        XCTAssertTrue(edited.contains(#""schema":{"extra":2e+3}"#))
        XCTAssertTrue(edited.contains(#""w":320,"color":"blue","other":{"one":true}"#))
        XCTAssertTrue(edited.contains("\"richText\""))
        XCTAssertEqual(WhiteboardSnapshot(edited)?.textShapes.first?.text, "🍎, {x} \"ok\"\nPart 2")
        XCTAssertNil(board.updating("gone", text: "no-op"))
    }

    func testCreationSupportsAllRecordContainersAndCollisionFreeDocumentDefaults() throws {
        let containers = [#"{"store":{}}"#, #"{"records":{}}"#, #"{"document":{"records":{}}}"#]
        for container in containers {
            let first = try XCTUnwrap(WhiteboardSnapshot(container)?.adding("  New text "))
            let board = try XCTUnwrap(WhiteboardSnapshot(first))
            XCTAssertEqual(board.textShapes.map(\.text), ["New text"])
            XCTAssertTrue(first.contains("\"page:page\""))
            XCTAssertTrue(first.contains("\"document:document\""))
            let second = try XCTUnwrap(board.adding("Next"))
            XCTAssertEqual(WhiteboardSnapshot(second)?.textShapes.map(\.text), ["New text", "Next"])
            XCTAssertNil(board.adding("   "))
        }
    }

    func testRemovingShapeDeletesOnlyItsOwnBindingsAndRecordKey() throws {
        let source = """
        {"document":{"records":{"other-key":\(textRecord),
        "a":{"typeName":"binding","toId":"shape:note"},"b":{"typeName":"binding","fromId":"shape:note"},
        "c":{"typeName":"binding","fromId":"shape:keep"},"d":{"typeName":"shape","type":"geo"}}}}
        """
        let board = try XCTUnwrap(WhiteboardSnapshot(source))
        let edited = try XCTUnwrap(board.removing("shape:note"))
        XCTAssertFalse(edited.contains("shape:note"))
        XCTAssertTrue(edited.contains(#""c":{"typeName":"binding","fromId":"shape:keep"}"#))
        XCTAssertTrue(edited.contains(#""d":{"typeName":"shape","type":"geo"}"#))
        XCTAssertNotNil(WhiteboardSnapshot(edited))
        XCTAssertNil(board.removing("d"))
    }

    func testIncompatibleAndAmbiguousSnapshotsDoNotOfferStructuredChanges() {
        for input in ["{}", "[]", "nil", #"{"store":1}"#, #"{"store":{},"store":{}}"#] {
            XCTAssertNil(WhiteboardSnapshot(input))
        }
    }

    func testReadRichTextParagraphsAndHardBreaks() throws {
        let source = """
        {"records":{"key":{"type":"text","typeName":"shape","props":{"richText":{"content":[
        {"content":[{"text":"One"},{"type":"hardBreak"},{"text":"Two"}]},{"content":[{"text":"Three"}]}
        ]}}}}}
        """
        let board = try XCTUnwrap(WhiteboardSnapshot(source))
        XCTAssertEqual(board.textShapes.first?.text, "One\nTwo\nThree")
    }

    func testNativePreviewFitsRotatedShapesAndRequiresFullSupport() throws {
        let board = try XCTUnwrap(WhiteboardSnapshot(#"{"records":{"one":\#(textRecord)}}"#))
        let drawing = try XCTUnwrap(WhiteboardDrawing(board))
        XCTAssertEqual(drawing.marks.count, 1)
        XCTAssertGreaterThan(drawing.bounds.width, 300)
        XCTAssertGreaterThan(drawing.bounds.height, 60)
        let unsupported = #"{"typeName":"shape","type":"video"}"#
        let mixed = #"{"records":{"one":\#(textRecord),"two":\#(unsupported)}}"#
        XCTAssertNil(WhiteboardDrawing(try XCTUnwrap(WhiteboardSnapshot(mixed))))
    }

    func testDimensionsAllowClearingUnquotedValueThenRetypingWithoutDuplicatingKeys() throws {
        let text = "~~~ tldraw   width=321 data-id=ok  \n{}\n~~~"
        var block = try XCTUnwrap(MarkdownBlocks(text).sources.first)
        block.setBoardAttribute(.width, to: "")
        block.setBoardAttribute(.width, to: "250")
        XCTAssertEqual(block.rendered, "~~~ tldraw   width=\"250\" data-id=ok  \n{}\n~~~")
    }
}
