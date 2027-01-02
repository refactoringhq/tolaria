import XCTest
@testable import TolariaCore

final class TabletSlideTests: XCTestCase {
    let wide = TabletSlide(width: 1180)
    let narrow = TabletSlide(width: 768)

    func testListAndSidebarMoveTogetherAndCanBeReversedAnywhere() {
        let start = wide.position(.library)
        XCTAssertEqual(start, 552)
        XCTAssertEqual(wide.leading(at: start), 552)
        let half = wide.position(start: start, translation: -130, rtl: false)
        XCTAssertEqual(half, 422)
        XCTAssertEqual(wide.leading(at: half), 422)
        XCTAssertEqual(wide.position(start: half, translation: 47, rtl: false), 469)
        XCTAssertEqual(wide.position(start: half, translation: -900, rtl: false), 0)
        XCTAssertEqual(wide.position(start: 0, translation: -900, rtl: true), 552)
    }

    func testCompactTabletSwitchesTheLeadingPaneWithoutSqueezingTheDocument() {
        XCTAssertEqual(narrow.leading(at: narrow.position(.editor)), 0)
        XCTAssertEqual(narrow.leading(at: narrow.position(.notes)), 264)
        XCTAssertEqual(narrow.leading(at: narrow.position(.library)), 264)
        XCTAssertEqual(narrow.leading(at: 490), 264)
        XCTAssertEqual(narrow.leading(at: 125), 125)
    }

    func testProjectionMayCrossBothStagesButAReversalSettlesToTheNearest() {
        XCTAssertEqual(wide.settle(at: 100, velocity: 2500, rtl: false), .library)
        XCTAssertEqual(wide.settle(at: 560, velocity: -2100, rtl: false), .editor)
        XCTAssertEqual(wide.settle(at: 240, velocity: -450, rtl: true), .notes)
        XCTAssertEqual(wide.settle(at: 240, velocity: 0, rtl: false), .notes)
        XCTAssertEqual(narrow.settle(at: 540, velocity: 0, rtl: false), .library)
    }
}
