import PDFKit
import XCTest
@testable import TolariaCore

final class DecorationExportTests: XCTestCase {
    func testPDFPaintsHighlightBehindWordsAndStrikeAcrossTheGap() throws {
        let white = try gapPixels("**red      blue**")
        let highlighted = try gapPixels("==**red      blue**==")
        let struck = try gapPixels("~~**red      blue**~~")
        XCTAssertTrue(white.allSatisfy { $0 == 255 })
        XCTAssertGreaterThan(highlighted.filter { $0 < 224 }.count, 8)
        XCTAssertTrue(struck.contains { $0 < 180 })
        XCTAssertLessThan(struck.filter { $0 < 240 }.count, 6)
    }

    /// The middle of the space contains no glyphs. Sample its blue channel
    /// so both yellow paper and a dark strikethrough are observable.
    private func gapPixels(_ source: String) throws -> [UInt8] {
        let writer = try NativePDF(title: "Styles")
        try writer.draw(ExportLine(text: source, style: .text))
        let pdf = try XCTUnwrap(PDFDocument(data: writer.finish()))
        let page = try XCTUnwrap(pdf.page(at: 0))
        let label = try XCTUnwrap(page.string?.components(separatedBy: .newlines).first)
        XCTAssertTrue(label.hasPrefix("red") && label.hasSuffix("blue"), label)
        let left = page.characterBounds(at: 2)
        let right = page.characterBounds(at: max(0, label.utf16.count - 4))
        let center = CGPoint(x: (left.maxX + right.minX) / 2, y: left.midY)
        let context = try XCTUnwrap(CGContext(
            data: nil, width: 4, height: 56, bitsPerComponent: 8, bytesPerRow: 16,
            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        ))
        context.setFillColor(gray: 1, alpha: 1)
        context.fill(CGRect(x: 0, y: 0, width: 4, height: 56))
        context.translateBy(x: 2 - 2 * center.x, y: 28 - 2 * center.y)
        context.scaleBy(x: 2, y: 2)
        context.drawPDFPage(try XCTUnwrap(page.pageRef))
        let data = try XCTUnwrap(context.data).assumingMemoryBound(to: UInt8.self)
        return (0..<56).map { data[$0 * 16 + 10] }
    }
}
