import XCTest
@testable import TolariaCore

final class EditorTypographyTests: XCTestCase {
    func testDefaultMatchesBothEditorLayouts() {
        let style = MarkdownTypography()
        XCTAssertEqual(style.family, .system)
        XCTAssertEqual(style.pointSize, 17)
        XCTAssertEqual(style.size(for: .heading(1, tablet: false)), 30.6)
        XCTAssertEqual(style.size(for: .heading(1, tablet: true)), 34)
        XCTAssertEqual(style.size(for: .heading(2, tablet: true)), 21)
        XCTAssertNotEqual(style, MarkdownTypography(family: .serif))
    }

    func testOutOfRangePreferencesAreClampedToStepperBounds() {
        XCTAssertEqual(MarkdownTypography(pointSize: .min).pointSize, 15)
        XCTAssertEqual(MarkdownTypography(pointSize: .max).pointSize, 23)
    }

    func testStyledTypeScalesTogetherAndSourceCodeRetainsItsSize() {
        for size in 15...23 {
            let style = MarkdownTypography(family: .serif, pointSize: size)
            let ratio = CGFloat(size) / 17
            XCTAssertEqual(style.size(for: .heading(1, tablet: false)), 30.6 * ratio, accuracy: 0.001)
            XCTAssertEqual(style.size(for: .heading(1, tablet: true)), 34 * ratio, accuracy: 0.001)
            XCTAssertEqual(style.size(for: .heading(2, tablet: true)), 21 * ratio, accuracy: 0.001)
            XCTAssertEqual(style.size(for: .code), 16.8 * ratio, accuracy: 0.001)
            XCTAssertEqual(style.size(for: .source), 18)
        }
    }
}
