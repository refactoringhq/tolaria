import XCTest
@testable import TolariaCore

final class TabletColumnFitTests: XCTestCase {
    func testOpeningTheSidebarInPortraitKeepsTheListAndTheNote() {
        let slide = TabletSlide(width: 820)
        XCTAssertEqual(TabletLayout(width: 820).initial, .notes)
        XCTAssertTrue(slide.canFitBoth)
        XCTAssertEqual(slide.sidebar, 198)
        XCTAssertEqual(slide.list, 258)
        XCTAssertEqual(820 - slide.leading(at: slide.position(.library)), 364)
    }

    func testRoomForThreeColumnsDoesNotForceTheSidebarOpenAtLaunch() {
        XCTAssertFalse(TabletSlide(width: 817).canFitBoth)
        XCTAssertTrue(TabletSlide(width: 818).canFitBoth)
        XCTAssertEqual(TabletLayout(width: 903).initial, .notes)
        XCTAssertEqual(TabletLayout(width: 904).initial, .library)
        XCTAssertEqual(TabletLayout(width: 1024).initial, .library)
        XCTAssertEqual(TabletSlide(width: 1024).extent, 510)
    }

    func testPropertiesLeaveRoomForTheListAsSoonAsTheNoteFits() {
        XCTAssertEqual(TabletLayout(width: 929).inspecting(from: .library), .editor)
        XCTAssertEqual(TabletLayout(width: 930).inspecting(from: .library), .notes)
        XCTAssertEqual(TabletLayout(width: 930).inspecting(from: .editor), .editor)
        let small = TabletLayout(width: 930)
        XCTAssertEqual(TabletSlide(width: 620, layout: small).list, 258)
        let regular = TabletLayout(width: 1024)
        XCTAssertEqual(TabletSlide(width: 714, layout: regular).list, 274)
    }

    func testLargerTextRetainsTheWiderControlsAndReadingArea() {
        for width in [820.0, 904, 1024, 1119, 1120] {
            let layout = TabletLayout(width: width, accessibilityText: true)
            let slide = TabletSlide(width: width, layout: layout)
            XCTAssertEqual(slide.list, 340)
            XCTAssertEqual(slide.sidebar, width < 1120 ? 340 : 260)
            XCTAssertEqual(slide.canFitBoth, width >= 1120)
            XCTAssertEqual(layout.initial, width < 1120 ? .notes : .library)
        }
    }

    func testEveryRegularWindowLeavesSpaceToWriteWithTheSidebarOpen() {
        for width in stride(from: 615.0, through: 1600.0, by: 1) {
            let slide = TabletSlide(width: width)
            XCTAssertGreaterThanOrEqual(width - slide.leading(at: slide.extent), 328)
            XCTAssertTrue((258...410).contains(slide.list))
            XCTAssertEqual(slide.canFitBoth, width >= 818)
        }
        XCTAssertTrue(TabletLayout(width: 859).returnsToList)
        XCTAssertFalse(TabletLayout(width: 860).returnsToList)
    }
}
