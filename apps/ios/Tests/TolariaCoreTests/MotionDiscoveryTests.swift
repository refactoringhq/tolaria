#if DEBUG
import XCTest
@testable import TolariaCore

final class MotionDiscoveryTests: XCTestCase {
    func testUnusedAccessibilityFallbackStopsWhileViewDiscoveryContinues() {
        var clock = MotionDiscovery()
        XCTAssertEqual(clock.scan(at: 0), .all)
        XCTAssertNil(clock.scan(at: 99))
        XCTAssertEqual(clock.scan(at: 100), .all)
        XCTAssertEqual(clock.scan(at: 200), .all)
        XCTAssertEqual(clock.scan(at: 300), .views)
        XCTAssertNil(clock.scan(at: 1_049))
        XCTAssertEqual(clock.scan(at: 1_050), .views)
        XCTAssertEqual(clock.scan(at: 1_800), .views)
    }

    func testMissingControlsAreRetriedAfterBulkSelectionWithoutAnotherMount() {
        var clock = MotionDiscovery()
        for time in [0.0, 100, 200] { _ = clock.scan(at: time) }
        XCTAssertEqual(clock.scan(at: 300), .views)
        XCTAssertEqual(clock.scan(at: 1_050), .views)
        XCTAssertEqual(clock.scan(at: 1_800), .views)
        XCTAssertEqual(clock.scan(at: 2_550), .all)
        XCTAssertEqual(clock.scan(at: 3_300), .views)
        XCTAssertEqual(clock.scan(at: 4_050, needsFallback: true), .all)
    }

    func testAnotherMountedScreenRestartsDiscoveryImmediately() {
        var clock = MotionDiscovery()
        for time in [0.0, 100, 200, 300] { _ = clock.scan(at: time) }
        XCTAssertNil(clock.scan(at: 320))
        clock.invalidate()
        XCTAssertEqual(clock.scan(at: 321), .all)
        XCTAssertNil(clock.scan(at: 350))
        XCTAssertEqual(clock.scan(at: 421), .all)
    }

    func testExistingAccessibilityTargetsStillRefreshOnTheSteadyCadence() {
        var clock = MotionDiscovery()
        for time in [0.0, 100, 200] { _ = clock.scan(at: time) }
        XCTAssertEqual(clock.scan(at: 300, needsFallback: true), .all)
        XCTAssertNil(clock.scan(at: 500, needsFallback: true))
        XCTAssertEqual(clock.scan(at: 1_050, needsFallback: true), .all)
        XCTAssertEqual(clock.scan(at: 1_800), .views)
    }
}
#endif
