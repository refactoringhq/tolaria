import Foundation
#if canImport(CoreGraphics)
import CoreGraphics
#endif
import XCTest
@testable import TolariaCore

final class MarkdownLayoutTests: XCTestCase {
    func testRichAndSourceBodyStartAtMobileDensityBeforeDynamicTypeScaling() {
        let size = MarkdownTypography.bodySize
        XCTAssertEqual(size, 18)
        XCTAssertEqual(MarkdownTypography.codeSize(source: true), size)
        XCTAssertEqual(MarkdownTypography.codeSize(source: false), 16.8, accuracy: 0.001)
        XCTAssertEqual(MarkdownTypography.minimumHeight(size: size, lineHeight: 22), 27.6, accuracy: 0.001)
        XCTAssertEqual(MarkdownTypography.minimumHeight(size: 36, lineHeight: 44), 55.2, accuracy: 0.001)
        XCTAssertEqual(MarkdownTypography.minimumHeight(size: 36, lineHeight: 58), 58)
    }

    func testCompactSeparatorsExcludeCodeAndPreserveCRLF() {
        let text = "# Title\r\n\r\nBody\n  \n```\n\n```\n"
        let breaks = MarkdownSyntax.tokens(in: text).filter { $0.kind == .spacer }
        XCTAssertEqual(breaks.map { (text as NSString).substring(with: $0.range) }, ["\r\n", "  \n"])
    }

    func testTaskButtonsRepresentOnlyRealMarkersAndLabelText() {
        let text = "🍎\n- [ ] Walk\n  * [X] Read\n```\n- [ ] Example\n```"
        let markers = MarkdownSyntax.tokens(in: text).compactMap { MarkdownTaskMarker($0, in: text as NSString) }
        XCTAssertEqual(markers.map(\.checked), [false, true])
        XCTAssertEqual(markers.map(\.label), ["Walk", "Read"])
        XCTAssertEqual(markers.map { (text as NSString).substring(with: $0.range) }, ["- [ ]", "* [X]"])
    }

    func testAdjacentControlsKeep44PointHitAreaClearOfTaskText() throws {
        let text = "- [ ] Read"
        let token = try XCTUnwrap(MarkdownSyntax.tokens(in: text).first)
        let marker = try XCTUnwrap(MarkdownTaskMarker(token, in: text as NSString))
        let first = CGRect(x: 21, y: 12, width: 34, height: 20)
        let target = marker.buttonFrame(over: first)
        XCTAssertEqual(target, CGRect(x: 11, y: 0, width: 44, height: 44))
        XCTAssertFalse(target.contains(CGPoint(x: first.maxX + 1, y: first.midY)))
        let next = marker.buttonFrame(over: first.offsetBy(dx: 0, dy: 44))
        XCTAssertLessThanOrEqual(target.maxY, next.minY)
    }
}
