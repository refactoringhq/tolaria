import Foundation
#if canImport(CoreGraphics)
import CoreGraphics
#endif
import XCTest
@testable import TolariaCore

final class MarkdownLayoutTests: XCTestCase {
    func testDocumentTrackingMatchesTheDesignAndRelaxesForAccessibilityText() {
        for tablet in [false, true] {
            let tracking = (0...3).map {
                MarkdownTypography.tracking(level: $0, tablet: tablet, accessibility: false)
            }
            XCTAssertEqual(tracking, tablet ? [-0.3, -1.3, -0.5, 0] : [-0.24, -1.1, -0.6, 0])
            for level in 0...3 {
                XCTAssertEqual(MarkdownTypography.tracking(level: level, tablet: tablet, accessibility: true), 0)
            }
            XCTAssertEqual(MarkdownTypography.headingSize(level: 1, tablet: tablet), tablet ? 33 : 32)
            XCTAssertEqual(MarkdownTypography.headingSize(level: 2, tablet: tablet), 21)
        }
    }

    func testStyledBodyAndSourceScaleIndependentlyWithoutClippingTallGlyphs() {
        XCTAssertEqual(MarkdownTypography.bodySize, 17)
        XCTAssertEqual(MarkdownTypography.codeSize(source: true), 18)
        XCTAssertEqual(MarkdownTypography.codeSize(source: false), 16.8, accuracy: 0.001)
        func height(_ size: CGFloat, _ line: CGFloat, tablet: Bool = false, source: Bool = false) -> CGFloat {
            MarkdownTypography.minimumHeight(size: size, lineHeight: line, tablet: tablet, source: source)
        }
        XCTAssertEqual(height(17, 22), 25.84, accuracy: 0.001)
        XCTAssertEqual(height(17, 22, tablet: true), 26.69, accuracy: 0.001)
        XCTAssertEqual(height(18, 22, source: true), 27.6, accuracy: 0.001)
        XCTAssertEqual(height(36, 44), 54.72, accuracy: 0.001)
        XCTAssertEqual(height(36, 58), 58)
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

    func testCompactChecklistKeepsWideNonOverlappingTargetsClearOfTaskText() throws {
        let text = "- [ ] Read"
        let token = try XCTUnwrap(MarkdownSyntax.tokens(in: text).first)
        let marker = try XCTUnwrap(MarkdownTaskMarker(token, in: text as NSString))
        let first = CGRect(x: 21, y: 12, width: 34, height: 20)
        let target = marker.buttonFrame(over: first)
        XCTAssertEqual(target, CGRect(x: 11, y: 4, width: 44, height: 36))
        XCTAssertFalse(target.contains(CGPoint(x: first.maxX + 1, y: first.midY)))
        let next = marker.buttonFrame(over: first.offsetBy(dx: 0, dy: 36))
        XCTAssertLessThanOrEqual(target.maxY, next.minY)
    }
}
