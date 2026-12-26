import XCTest
@testable import TolariaCore

final class TabletTravelTests: XCTestCase {
    let slide = TabletSlide(width: 1180)

    func testSlideFinishesBeforeVisibilityChanges() {
        var travel = TabletTravel()
        travel.drag(on: slide, from: .notes, translation: -275)
        XCTAssertEqual(travel.position, 65)
        XCTAssertTrue(travel.tracking)
        let token = travel.settle(on: slide, target: .editor)
        XCTAssertEqual(travel.position, 0)
        XCTAssertFalse(travel.tracking)
        XCTAssertEqual(travel.complete(token), .editor)
        XCTAssertNil(travel.position)
        XCTAssertNil(travel.complete(token))
    }

    func testReversingMidAnimationStartsFromTheNewPositionAndRejectsLateCompletion() {
        var travel = TabletTravel()
        travel.drag(on: slide, from: .editor, translation: 285)
        let old = travel.settle(on: slide, target: .notes)
        travel.drag(on: slide, from: .editor, translation: -30)
        XCTAssertEqual(travel.position, 310)
        travel.drag(on: slide, from: .editor, translation: -55)
        XCTAssertEqual(travel.position, 285)
        let replacement = travel.settle(on: slide, target: .notes)
        XCTAssertNil(travel.complete(old))
        XCTAssertEqual(travel.complete(replacement), .notes)
    }

    func testRapidAccessibilityStepsUseThePendingDestination() {
        var travel = TabletTravel()
        let next = travel.adjust(on: slide, from: .editor, increment: true)
        XCTAssertEqual(next, .notes)
        let first = travel.settle(on: slide, target: next)
        XCTAssertEqual(travel.adjust(on: slide, from: .editor, increment: true), .library)
        XCTAssertEqual(travel.adjust(on: slide, from: .editor, increment: false), .editor)
        XCTAssertEqual(travel.complete(first), .notes)
    }

    func testExplicitReselectionOfCurrentStageOverridesARelease() {
        var travel = TabletTravel()
        travel.drag(on: slide, from: .notes, translation: -275)
        let token = travel.settle(on: slide, target: .editor)
        XCTAssertNil(travel.complete(token, ifCurrent: false))
        XCTAssertNil(travel.position)
        XCTAssertNil(travel.complete(token))
    }

    func testRotationAndInspectorCanCancelARelease() {
        var travel = TabletTravel()
        travel.drag(on: slide, from: .library, translation: -530)
        let old = travel.settle(on: slide, target: .editor)
        travel.cancel()
        XCTAssertNil(travel.complete(old))
        XCTAssertNil(travel.position)
        XCTAssertFalse(travel.tracking)
    }
}
