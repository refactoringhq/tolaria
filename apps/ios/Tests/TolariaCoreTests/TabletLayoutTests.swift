import XCTest
@testable import TolariaCore

final class TabletLayoutTests: XCTestCase {
    func testPortraitPropertiesUseTheListSpaceAndKeepTheEditorVisible() {
        let portrait = TabletLayout(width: 820)
        XCTAssertEqual(portrait.initial, .notes)
        XCTAssertEqual(portrait.inspecting(from: .notes), .editor)
        XCTAssertEqual(portrait.inspecting(from: .editor), .editor)
        XCTAssertEqual(portrait.inspecting(from: .library), .editor)
        XCTAssertEqual(portrait.inspectorWidth, 300)
    }

    func testSwappingListForInspectorPreservesTheLineLength() {
        for width in stride(from: 670.0, through: 888.0, by: 1) {
            let layout = TabletLayout(width: width)
            let previous = TabletSlide(width: width).list
            XCTAssertEqual(layout.inspectorWidth(replacing: .notes), previous)
            XCTAssertGreaterThanOrEqual(width - layout.inspectorWidth(replacing: .notes), 390)
        }
        XCTAssertEqual(TabletLayout(width: 820).inspectorWidth(replacing: .editor), 300)
        XCTAssertEqual(TabletLayout(width: 1180).inspectorWidth(replacing: .notes), 300)
        XCTAssertEqual(TabletLayout(width: 820, accessibilityText: true).inspectorWidth(replacing: .notes), 390)
        XCTAssertEqual(TabletLayout(width: 620).inspectorWidth(replacing: .notes), 254)
    }

    func testInspectorKeepsTheListOnlyIfTheDocumentStillFits() {
        XCTAssertEqual(TabletLayout(width: 1180).initial, .library)
        XCTAssertEqual(TabletLayout(width: 888).inspecting(from: .notes), .editor)
        XCTAssertEqual(TabletLayout(width: 914).inspecting(from: .notes), .notes)
        XCTAssertEqual(TabletLayout(width: 915).inspecting(from: .library), .notes)
        XCTAssertEqual(TabletLayout(width: 1024).inspecting(from: .notes), .notes)
        XCTAssertEqual(TabletLayout(width: 1510).inspecting(from: .library), .notes)
        XCTAssertEqual(TabletLayout(width: 1510).inspecting(from: .editor), .editor)
    }

    func testAccessibilityTextGivesPropertiesRoomWithoutCoveringTheDocument() {
        let portrait = TabletLayout(width: 820, accessibilityText: true)
        XCTAssertEqual(portrait.inspectorWidth, 390)
        XCTAssertEqual(portrait.inspecting(from: .library), .editor)
        XCTAssertEqual(TabletLayout(width: 1024, accessibilityText: true).inspecting(from: .notes), .editor)
        XCTAssertEqual(TabletLayout(width: 1180, accessibilityText: true).inspecting(from: .library), .notes)
        for width in stride(from: 615.0, through: 1600.0, by: 1) {
            let layout = TabletLayout(width: width, accessibilityText: true)
            let space = width - layout.inspectorWidth
            let slide = TabletSlide(width: space, layout: layout)
            let stage = layout.inspecting(from: .library)
            let available = space - slide.leading(at: slide.position(stage))
            XCTAssertGreaterThanOrEqual(available, stage == .notes ? 390 : 335)
            XCTAssertGreaterThanOrEqual(layout.inspectorWidth, TabletLayout(width: width).inspectorWidth)
            XCTAssertLessThanOrEqual(layout.inspectorWidth, min(390, width / 2))
        }
    }

    func testRegularWindowsReserveAnUnobstructedWritingArea() {
        for width in stride(from: 615.0, through: 1600.0, by: 1) {
            let layout = TabletLayout(width: width)
            let space = width - layout.inspectorWidth
            let slide = TabletSlide(width: space, layout: layout)
            let stage = layout.inspecting(from: .library)
            let list = slide.leading(at: slide.position(stage))
            XCTAssertGreaterThanOrEqual(space - list, 328, "Window width \(width)")
            XCTAssertLessThanOrEqual(layout.inspectorWidth, 300)
            XCTAssertGreaterThanOrEqual(layout.inspectorWidth, 250)
        }
    }
}
