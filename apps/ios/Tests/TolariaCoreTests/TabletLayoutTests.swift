import XCTest
@testable import TolariaCore

final class TabletLayoutTests: XCTestCase {
    func testRotationPreservesKeyboardSpaceUntilTheNewInsetArrives() {
        let portrait = TabletKeyboardSpace(width: 820, height: 769, top: 24, bottom: 387)
        let landscape = TabletKeyboardSpace(width: 1180, height: 324, top: 24, bottom: 472)
        let turning = TabletKeyboardSpace(width: 820, height: 324, top: 24, bottom: 832)
        let gap = TabletKeyboardSpace(width: 820, height: 1131, top: 24, bottom: 25)
        var rotation = TabletKeyboardRotation()
        rotation.update(from: landscape, to: turning)
        XCTAssertEqual(rotation.height(in: turning), 324)
        rotation.update(from: turning, to: gap)
        XCTAssertEqual(rotation.height(in: gap), 684)
        rotation.update(from: gap, to: portrait)
        XCTAssertEqual(rotation.height(in: portrait), 769)
        XCTAssertNil(rotation.reserved)
        rotation.update(from: portrait, to: gap)
        XCTAssertEqual(rotation.height(in: gap), 1131)
    }

    func testKeyboardDoesNotReserveSpaceForResizeOrAfterLeavingTheEditor() {
        let portrait = TabletKeyboardSpace(width: 820, height: 769, top: 24, bottom: 387)
        let turning = TabletKeyboardSpace(width: 1180, height: 769, top: 24, bottom: 27)
        let resized = TabletKeyboardSpace(width: 720, height: 769, top: 24, bottom: 25)
        var rotation = TabletKeyboardRotation()
        rotation.update(from: portrait, to: resized)
        XCTAssertNil(rotation.reserved)
        rotation.update(from: portrait, to: turning)
        XCTAssertEqual(rotation.height(in: turning), 409)
        rotation.update(from: turning, to: nil)
        XCTAssertNil(rotation.reserved)
        XCTAssertEqual(rotation.height(in: turning), 769)
    }

    func testInterruptedTurnNeverCachesTheTemporaryOversizedInset() {
        let landscape = TabletKeyboardSpace(width: 1180, height: 324, top: 24, bottom: 472)
        let transient = TabletKeyboardSpace(width: 820, height: 324, top: 24, bottom: 832)
        let gap = TabletKeyboardSpace(width: 820, height: 1131, top: 24, bottom: 25)
        var rotation = TabletKeyboardRotation()
        rotation.update(from: landscape, to: transient)
        rotation.update(from: transient, to: landscape)
        rotation.update(from: landscape, to: transient)
        rotation.update(from: transient, to: gap)
        XCTAssertEqual(rotation.height(in: gap), 684)
    }

    func testReturningToPortraitUsesItsOwnKeyboardHeightInOneStep() {
        let portrait = TabletKeyboardSpace(width: 820, height: 769, top: 24, bottom: 387)
        let turning = TabletKeyboardSpace(width: 1180, height: 769, top: 24, bottom: 27)
        let landscape = TabletKeyboardSpace(width: 1180, height: 324, top: 24, bottom: 472)
        let returning = TabletKeyboardSpace(width: 820, height: 324, top: 24, bottom: 832)
        let gap = TabletKeyboardSpace(width: 820, height: 1131, top: 24, bottom: 25)
        var rotation = TabletKeyboardRotation()
        rotation.update(from: portrait, to: turning)
        rotation.update(from: turning, to: landscape)
        rotation.update(from: landscape, to: returning)
        rotation.update(from: returning, to: gap)
        XCTAssertEqual(rotation.height(in: gap), 769)
        rotation.update(from: gap, to: portrait)
        XCTAssertNil(rotation.reserved)
    }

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
