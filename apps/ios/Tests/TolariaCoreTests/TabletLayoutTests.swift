import XCTest
@testable import TolariaCore

final class TabletLayoutTests: XCTestCase {
    func testLibraryControlsClearTheRisingKeyboardAndItsFormattingBar() {
        // Model the lag seen on the 820-by-1180 iPad Air when the keyboard
        // and its accessory reach the list before the safe area catches up.
        let samples = [(25.0, 157.0), (46.0, 192.0), (68.0, 207.0), (136.0, 255.0), (211.0, 309.0)]
        for (inset, covered) in samples {
            let lift = TabletKeyboardSpace.libraryLift(at: inset, toward: 387, barHeight: 70)
            XCTAssertGreaterThanOrEqual(inset + lift, covered)
        }
    }

    func testLibraryControlsSettleWithoutOvershootingOrChangingDismissal() {
        for proposed in [387.0, 472.0] {
            var previous = 0.0
            for step in 0...100 {
                let inset = proposed * Double(step) / 100
                let lift = TabletKeyboardSpace.libraryLift(at: inset, toward: proposed, barHeight: 70)
                XCTAssertGreaterThanOrEqual(inset + lift, previous)
                XCTAssertLessThanOrEqual(inset + lift, proposed)
                previous = inset + lift
            }
            XCTAssertEqual(previous, proposed)
        }
        for (current, end) in [(0.0, 387.0), (25, 70), (25, 25), (387, 25), (472, 387)] {
            XCTAssertEqual(TabletKeyboardSpace.libraryLift(at: current, toward: end, barHeight: 70), 0)
        }
    }

    func testRotatingAnOpenKeyboardDoesNotReplayTheLift() {
        let portrait = TabletKeyboardSpace(width: 820, height: 769, top: 24, bottom: 387)
        let turning = TabletKeyboardSpace(width: 1180, height: 769, top: 24, bottom: 27)
        let landscape = TabletKeyboardSpace(width: 1180, height: 324, top: 24, bottom: 472)
        var rotation = TabletKeyboardRotation()
        XCTAssertEqual(rotation.openingInset(in: portrait), 387)
        rotation.update(from: portrait, to: turning)
        XCTAssertEqual(rotation.openingInset(in: landscape), 0)
        rotation.update(from: turning, to: landscape)
        XCTAssertEqual(rotation.openingInset(in: landscape), 0)
        rotation.update(from: landscape, to: nil)
        XCTAssertEqual(rotation.openingInset(in: nil), 0)
        XCTAssertEqual(rotation.openingInset(in: landscape), 472)
    }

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
        XCTAssertEqual(portrait.inspectorWidth, 310)
    }

    func testSwappingListForInspectorPreservesTheLineLength() {
        for width in stride(from: 670.0, through: 888.0, by: 1) {
            let layout = TabletLayout(width: width)
            let previous = TabletSlide(width: width, stage: .notes).list
            XCTAssertEqual(layout.inspectorWidth(replacing: .notes), previous)
            XCTAssertGreaterThanOrEqual(width - layout.inspectorWidth(replacing: .notes), 390)
        }
        XCTAssertEqual(TabletLayout(width: 820).inspectorWidth(replacing: .editor), 310)
        XCTAssertEqual(TabletLayout(width: 1180).inspectorWidth(replacing: .notes), 310)
        XCTAssertEqual(TabletLayout(width: 820, accessibilityText: true).inspectorWidth(replacing: .notes), 390)
        XCTAssertEqual(TabletLayout(width: 620).inspectorWidth(replacing: .notes), 260)
    }

    func testInspectorKeepsTheListOnlyIfTheDocumentStillFits() {
        XCTAssertEqual(TabletLayout(width: 1180).initial, .library)
        XCTAssertEqual(TabletLayout(width: 888).inspecting(from: .notes), .editor)
        XCTAssertEqual(TabletLayout(width: 929).inspecting(from: .notes), .editor)
        XCTAssertEqual(TabletLayout(width: 930).inspecting(from: .library), .notes)
        XCTAssertEqual(TabletLayout(width: 1024).inspecting(from: .notes), .notes)
        XCTAssertEqual(TabletLayout(width: 1510).inspecting(from: .library), .library)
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
            let space = width - layout.inspectorWidth(replacing: .library)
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
            let space = width - layout.inspectorWidth(replacing: .library)
            let slide = TabletSlide(width: space, layout: layout)
            let stage = layout.inspecting(from: .library)
            let list = slide.leading(at: slide.position(stage))
            XCTAssertGreaterThanOrEqual(space - list, 328, "Window width \(width)")
            XCTAssertLessThanOrEqual(layout.inspectorWidth, 310)
            XCTAssertGreaterThanOrEqual(layout.inspectorWidth, 250)
        }
    }
}
