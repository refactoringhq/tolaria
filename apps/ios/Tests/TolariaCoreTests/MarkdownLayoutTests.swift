import Foundation
#if canImport(CoreGraphics)
import CoreGraphics
#endif
import XCTest
@testable import TolariaCore

final class MarkdownLayoutTests: XCTestCase {
    func testPreviewsStayOutsideTypingAndMoveByTheUTF16Delta() {
        let line = NSRange(10..<25)
        let old = EditorPreviewLayout(length: 40, blocks: [NSRange(1..<10)], pictures: [NSRange(25..<35)])
        let next = EditorPreviewLayout(length: 42, blocks: [NSRange(1..<10)], pictures: [NSRange(27..<37)])
        XCTAssertTrue(next.canReuse(old, outside: NSRange(10..<27)))
        XCTAssertTrue(old.canReuse(next, outside: line))
        XCTAssertTrue(old.canReuse(old, outside: line))
        XCTAssertFalse(old.canReuse(old, outside: NSRange(9..<25)))
        XCTAssertFalse(old.canReuse(old, outside: NSRange(10..<26)))
    }

    func testRevealingReplacingOrResizingAPreviewResetsItsSpace() {
        let line = NSRange(10..<25)
        let block = NSRange(25..<35)
        let old = EditorPreviewLayout(length: 40, blocks: [block])
        for next in [
            EditorPreviewLayout(length: 40),
            EditorPreviewLayout(length: 40, pictures: [block]),
            EditorPreviewLayout(length: 40, blocks: [block], editing: IndexSet(integer: 0)),
            EditorPreviewLayout(length: 40, blocks: [NSRange(25..<34)]),
            EditorPreviewLayout(length: 41, blocks: [block]),
            EditorPreviewLayout(length: 40, blocks: [NSRange(0..<40)])
        ] {
            XCTAssertFalse(next.canReuse(old, outside: line))
            XCTAssertFalse(old.canReuse(next, outside: line))
        }
    }

    func testTypingInOneParagraphPreservesSurroundingFormattingAndUTF16Offsets() {
        let prefix = "# Café 🏝️\r\n- [x] **Walk** the dog\n"
        let suffix = "\r\n> Try [Maps](trip.md) or [[Musée|🏛️]]\n~~~swift\nlet a = 1\n~~~\n"
        var syntax = EditorSyntax()
        XCTAssertNil(syntax.update(prefix + "Buy" + suffix, mode: .styled))
        for line in ["Buy 🎟️", "- [ ] **Book** *two*", "🥐 ==food==", "Use $x$.", "", "é", "e\u{301}"] {
            let text = prefix + line + suffix
            let caret = (prefix + line).utf16.count
            let changed = syntax.update(text, mode: .styled, caret: caret)
            XCTAssertEqual(changed, NSRange(location: prefix.utf16.count, length: line.utf16.count + 2))
            XCTAssertEqual(syntax.tokens, MarkdownSyntax.tokens(in: text, editor: true))
        }
    }

    func testMultilineSyntaxOrAnotherEditInvalidatesTheParagraph() {
        let pairs = [
            ("A\nB\nC", "A\nB\nD"),
            ("A\nB\nC", "A\n~~~\nC"),
            ("A\n~~~\nC", "A\nB\nC"),
            ("~~~\ncode\n~~~", "~~~\n**literal**\n~~~"),
            ("A\nB\nC", "A\n\nB\nC"),
            ("A\nB\nC", "A\n$$\nC"),
            ("$$\nx\n$$", "$$\ny\n$$"),
            ("A\nB\nC", "A\r\nB\nC"),
            ("é\nx\nC", "e\u{301}\ny\nC")
        ]
        for (old, next) in pairs {
            var syntax = EditorSyntax()
            XCTAssertNil(syntax.update(old, mode: .styled))
            XCTAssertNil(syntax.update(next, mode: .styled, caret: old.hasPrefix("~~~") ? 5 : 2), old)
            XCTAssertEqual(syntax.tokens, MarkdownSyntax.tokens(in: next, editor: true))
        }
    }

    func testInlineEquationElsewhereStillAllowsOneLineToChange() {
        let text = "$x+y$.\nCheck\n\n**Later**"
        var syntax = EditorSyntax()
        XCTAssertNil(syntax.update(text, mode: .styled))
        let changed = text.replacingOccurrences(of: "Check", with: "Check ✅")
        let line = syntax.update(changed, mode: .styled, caret: 9)
        XCTAssertEqual(line, (changed as NSString).lineRange(for: NSRange(location: 9, length: 0)))
        XCTAssertEqual(syntax.tokens, MarkdownSyntax.tokens(in: changed, editor: true))
    }

    func testChangingSourceModeRefreshesEquationsOutsideTheCaretLine() {
        let text = "abc\n$x$."
        var syntax = EditorSyntax()
        XCTAssertNil(syntax.update(text, mode: .styled))
        XCTAssertNil(syntax.update(text, mode: .source, caret: 1))
        XCTAssertEqual(syntax.tokens, MarkdownSyntax.tokens(in: text))
        XCTAssertNil(syntax.update(text, mode: .styled, caret: NSNotFound))
        XCTAssertEqual(syntax.tokens, MarkdownSyntax.tokens(in: text, editor: true))
    }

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
