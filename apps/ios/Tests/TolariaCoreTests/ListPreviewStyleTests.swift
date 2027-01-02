import XCTest
@testable import TolariaCore

final class ListPreviewStyleTests: XCTestCase {
    func testMissingOrInvalidLinePreferenceUsesDeviceDefaults() {
        for value in [-1, 0, 4] {
            XCTAssertEqual(style(lines: value).lineLimit, 1)
            XCTAssertEqual(style(lines: value, tablet: true).lineLimit, 2)
            XCTAssertEqual(style(lines: value, large: true).lineLimit, 3)
        }
    }

    func testExplicitLineCountSurvivesSizeChanges() {
        for lines in 1...3 {
            XCTAssertEqual(style(lines: lines, large: true).lineLimit, lines)
            XCTAssertEqual(style(lines: lines, tablet: true).lineLimit, lines)
        }
    }

    func testThumbnailsRespectVisibilityAndMakeRoomForAccessibilityText() {
        XCTAssertTrue(style().showsImages)
        XCTAssertFalse(style(images: false).showsImages)
        XCTAssertFalse(style(large: true).showsImages)
    }

    private func style(
        lines: Int = 0, images: Bool = true, tablet: Bool = false, large: Bool = false
    ) -> ListPreviewStyle {
        ListPreviewStyle(lines: lines, images: images, tablet: tablet, accessibilityText: large)
    }
}
