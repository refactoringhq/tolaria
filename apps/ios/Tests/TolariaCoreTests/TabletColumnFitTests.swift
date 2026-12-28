import XCTest
@testable import TolariaCore

final class TabletColumnFitTests: XCTestCase {
    func testOpeningTheSidebarInPortraitKeepsTheListAndTheNote() {
        let slide = TabletSlide(width: 820)
        XCTAssertEqual(TabletLayout(width: 820).initial, .notes)
        XCTAssertTrue(slide.canFitBoth)
        XCTAssertEqual(slide.sidebar, 212)
        XCTAssertEqual(slide.list, 279)
        XCTAssertEqual(820 - slide.leading(at: slide.position(.library)), 329)
    }

    func testRoomForThreeColumnsDoesNotForceTheSidebarOpenAtLaunch() {
        XCTAssertFalse(TabletSlide(width: 800).canFitBoth)
        XCTAssertTrue(TabletSlide(width: 801).canFitBoth)
        XCTAssertEqual(TabletLayout(width: 903).initial, .notes)
        XCTAssertEqual(TabletLayout(width: 904).initial, .library)
        XCTAssertEqual(TabletLayout(width: 1024).initial, .library)
        XCTAssertEqual(TabletSlide(width: 1024).extent, 557)
    }

    func testPropertiesLeaveRoomForTheListAsSoonAsTheNoteFits() {
        XCTAssertEqual(TabletLayout(width: 888).inspecting(from: .library), .editor)
        XCTAssertEqual(TabletLayout(width: 889).inspecting(from: .library), .notes)
        XCTAssertEqual(TabletLayout(width: 889).inspecting(from: .editor), .editor)
        let small = TabletLayout(width: 889)
        XCTAssertEqual(TabletSlide(width: 589, layout: small).list, 261)
        let regular = TabletLayout(width: 1024)
        XCTAssertEqual(TabletSlide(width: 724, layout: regular).list, 345)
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
            XCTAssertTrue((255...345).contains(slide.list))
            XCTAssertEqual(slide.canFitBoth, width >= 801)
        }
        XCTAssertTrue(TabletLayout(width: 843).returnsToList)
        XCTAssertFalse(TabletLayout(width: 844).returnsToList)
    }
}
