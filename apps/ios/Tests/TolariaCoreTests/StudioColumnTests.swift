import XCTest
@testable import TolariaCore

final class StudioColumnTests: XCTestCase {
    func testSnapDestinationMatchesTheFinalColumnGeometryInBothDirections() {
        let library = TabletSlide(width: 1180)
        let notes = TabletSlide(width: 1180, stage: .notes)
        var drag = TabletTravel()
        let closing = drag.settle(on: library, target: .notes)
        XCTAssertEqual(drag.position, notes.position(.notes))
        XCTAssertEqual(drag.complete(closing), .notes)
        let opening = drag.settle(on: notes, target: .library)
        XCTAssertEqual(drag.position, library.position(.library))
        XCTAssertEqual(drag.complete(opening), .library)
    }

    func testDividerUsesTheOriginalWidthAndYieldsToNavigationBeyondTheResizeRange() {
        let slide = TabletSlide(width: 1180)
        let drag = TabletListResize(slide: slide)
        XCTAssertEqual(drag.width(at: 20), 336)
        XCTAssertEqual(drag.width(at: -35), 281)
        XCTAssertEqual(drag.width(at: 100), 410)
        XCTAssertEqual(drag.width(at: -65), 258)
        XCTAssertEqual(drag.width(at: -200), 258)
        XCTAssertEqual(drag.width(at: 130), 410)
        XCTAssertEqual(drag.width(at: 131), 410)
        XCTAssertEqual(drag.width(at: 250), 410)
    }

    func testUserWidthIsConstrainedDuringRotationAndRecoveredWhenSpaceReturns() {
        let wide = TabletSlide(width: 1180, preferred: 394)
        let narrow = TabletSlide(width: 820, preferred: 394)
        XCTAssertEqual(wide.list, 394)
        XCTAssertEqual(narrow.list, 267)
        XCTAssertEqual(TabletSlide(width: 1180, stage: .notes).list, 406)
        XCTAssertEqual(TabletSlide(width: 820, stage: .notes).list, 282)
        XCTAssertEqual(TabletListResize(slide: narrow).width(at: 20), 267)
    }

    func testOutwardDragsKeepTheirLimitAndInnerEdgesHandOffOnlyExcessMotion() {
        let drag = TabletListResize(slide: TabletSlide(width: 1180))
        var travel = TabletTravel()
        for offset in [130, 131, 300] {
            XCTAssertEqual(drag.update(&travel, at: CGFloat(offset), from: .library, locked: false), 410)
            XCTAssertNil(travel.position)
        }
        XCTAssertEqual(drag.update(&travel, at: -70, from: .library, locked: false), 258)
        XCTAssertNil(travel.position)
        XCTAssertEqual(drag.update(&travel, at: -71, from: .library, locked: false), 258)
        XCTAssertEqual(travel.position, 493)
        XCTAssertEqual(drag.update(&travel, at: -72, from: .library, locked: false), 258)
        XCTAssertEqual(travel.position, 492)
        XCTAssertEqual(drag.update(&travel, at: -12, from: .library, locked: false), 304)
        XCTAssertFalse(travel.tracking)
    }

    func testResizeFromNotesCanRevealLibraryUnlessPropertiesLocksTheStage() {
        let drag = TabletListResize(slide: TabletSlide(width: 1180, stage: .notes))
        var travel = TabletTravel()
        XCTAssertEqual(drag.update(&travel, at: 17, from: .notes, locked: false), 410)
        XCTAssertEqual(travel.position, 411)
        XCTAssertEqual(drag.update(&travel, at: 200, from: .notes, locked: true), 410)
        XCTAssertNil(travel.position)
        XCTAssertEqual(drag.update(&travel, at: -200, from: .notes, locked: true), 258)
        XCTAssertNil(travel.position)
    }

    func testOpeningPropertiesRespectsBothTheBreakpointAndTheChosenColumns() {
        let compact = TabletLayout(width: 1129)
        let wide = TabletLayout(width: 1130)
        XCTAssertEqual(compact.inspecting(from: .library), .notes)
        XCTAssertEqual(wide.inspecting(from: .library), .library)
        XCTAssertEqual(wide.inspecting(from: .notes), .notes)
        XCTAssertEqual(wide.inspecting(from: .editor), .editor)
        XCTAssertEqual(wide.inspectorWidth(replacing: .library), 286)
        XCTAssertEqual(wide.inspectorWidth(replacing: .notes), 310)
    }

    func testAllFourColumnsProtectTheEditorAtEveryLandscapeWidth() {
        for width in stride(from: 1130.0, through: 1600, by: 1) {
            let layout = TabletLayout(width: width)
            let space = width - layout.inspectorWidth(replacing: .library)
            let slide = TabletSlide(width: space, layout: layout)
            XCTAssertTrue(slide.canFitBoth)
            XCTAssertEqual(slide.sidebar, 216)
            XCTAssertTrue((258...410).contains(slide.list))
            XCTAssertGreaterThanOrEqual(space - slide.extent, 355)
        }
    }

    func testLargeAccessibilitySizesKeepAReadableEditorInsteadOfForcingFourColumns() {
        let layout = TabletLayout(width: 1194, accessibilityText: true)
        XCTAssertEqual(layout.inspecting(from: .library), .notes)
        XCTAssertEqual(layout.inspectorWidth(replacing: .library), 390)
    }
}
