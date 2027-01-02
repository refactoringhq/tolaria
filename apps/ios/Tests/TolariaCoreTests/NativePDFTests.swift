import PDFKit
import XCTest
@testable import TolariaCore

final class NativePDFTests: XCTestCase {
    func testNativePortableDocumentRendersMarkdownAndPreservesCode() throws {
        let source = """
        ---
        type: Essay
        private: hidden frontmatter
        ---
        # Research Plan
        Keep **writing** and [read the notes](https://example.invalid).
        - [x] Review the draft
        > Quoted text
        ~~~swift
        let literal = "**literal**"
        ~~~
        """
        let export = NoteExport(path: "Plan.md", source: source, format: .pdf)
        let data = try export.render()
        let document = try XCTUnwrap(PDFDocument(data: data))
        let text = try XCTUnwrap(document.string)
        XCTAssertEqual(document.pageCount, 1)
        XCTAssertTrue(text.contains("Research Plan"))
        XCTAssertTrue(text.contains("Keep writing and read the notes"))
        XCTAssertTrue(text.contains("Review the draft"))
        XCTAssertTrue(text.contains("Quoted text"))
        XCTAssertTrue(text.contains("**literal**"))
        XCTAssertFalse(text.contains("**writing**"))
        XCTAssertFalse(text.contains("hidden frontmatter"))
        XCTAssertFalse(text.contains("example.invalid"))
    }

    func testBlankNoteAndLongUnbrokenLinesProduceValidPagesWithoutLosingTail() throws {
        let blank = NoteExport(path: "blank.md", source: "", format: .pdf)
        XCTAssertEqual(try PDFDocument(data: blank.render())?.pageCount, 1)
        let body = String(repeating: "abc123", count: 2600) + "\nLast line here"
        let long = NoteExport(path: "long.md", source: body, format: .pdf)
        let output = try XCTUnwrap(PDFDocument(data: long.render()))
        XCTAssertGreaterThan(output.pageCount, 2)
        XCTAssertTrue(output.page(at: output.pageCount - 1)?.string?.contains("Last line here") == true)
    }

    func testLocalImageIsEmbeddedInPDFWithoutAFileReference() throws {
        let surface = try XCTUnwrap(CGContext(data: nil, width: 20, height: 20, bitsPerComponent: 8,
                                             bytesPerRow: 80, space: CGColorSpaceCreateDeviceRGB(),
                                             bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        surface.setFillColor(CGColor(gray: 0.3, alpha: 1))
        surface.fill(CGRect(x: 0, y: 0, width: 20, height: 20))
        let image = try XCTUnwrap(surface.makeImage())
        let body = "![embedded picture](attachments/a.png)\nFinal paragraph."
        let export = NoteExport(path: "draft.md", source: body, format: .pdf)
        let bytes = try export.render(assets: ["attachments/a.png"]) { _ in image }
        let text = try XCTUnwrap(PDFDocument(data: bytes)?.string)
        XCTAssertFalse(text.contains("embedded picture"))
        XCTAssertTrue(text.contains("Final paragraph."))
        let provider = try XCTUnwrap(CGDataProvider(data: bytes as CFData))
        let document = try XCTUnwrap(CGPDFDocument(provider))
        let page = try XCTUnwrap(document.page(at: 1)?.dictionary)
        var resources: CGPDFDictionaryRef?
        var objects: CGPDFDictionaryRef?
        XCTAssertTrue(CGPDFDictionaryGetDictionary(page, "Resources", &resources))
        XCTAssertTrue(CGPDFDictionaryGetDictionary(try XCTUnwrap(resources), "XObject", &objects))
        XCTAssertGreaterThan(CGPDFDictionaryGetCount(try XCTUnwrap(objects)), 0)
    }

    func testOnlyLocalInventoryImagesReachRendererAndMissingImagesKeepALabel() throws {
        let body = """
        ![A sketch](<attachments/my drawing.png> "title")
        ![External](https://example.invalid/a.png)
        ![Missing](attachments/missing.jpg)
        ![Escape](../escape.png)
        """
        let export = NoteExport(path: "draft.md", source: body, format: .pdf)
        var requests = [String]()
        let bytes = try export.render(assets: ["attachments/my drawing.png", "../escape.png"]) { asset in
            requests.append(asset.path)
            return nil
        }
        let text = try XCTUnwrap(PDFDocument(data: bytes)?.string)
        XCTAssertEqual(requests, ["attachments/my drawing.png"])
        XCTAssertTrue(text.contains("A sketch"))
        XCTAssertTrue(text.contains("Missing"))
        XCTAssertFalse(text.contains("example.invalid"))
    }

    func testPaperSizeChangesPageDimensionsAndRepaginatesWithoutDroppingContent() throws {
        let lines = (1...39).map { "Line \($0)" }.joined(separator: "\n") + "\nFinal tail line"
        let export = NoteExport(path: "Pages.md", source: lines, format: .pdf)
        let isoA4 = try XCTUnwrap(PDFDocument(data: try export.render(paper: .isoA4)))
        let letter = try XCTUnwrap(PDFDocument(data: try export.render(paper: .letter)))
        XCTAssertEqual(isoA4.page(at: 0)?.bounds(for: .mediaBox).size, CGSize(width: 595, height: 842))
        XCTAssertEqual(letter.page(at: 0)?.bounds(for: .mediaBox).size, CGSize(width: 612, height: 792))
        XCTAssertGreaterThanOrEqual(letter.pageCount, isoA4.pageCount)
        XCTAssertTrue(isoA4.page(at: isoA4.pageCount - 1)?.string?.contains("Final tail line") == true)
        XCTAssertTrue(letter.page(at: letter.pageCount - 1)?.string?.contains("Final tail line") == true)
    }
}
