import XCTest
@testable import TolariaCore

final class LeadingNoteSwipeTests: XCTestCase {
    func testTabletMirrorsTheTwoButtonTrayWithoutChangingPhoneSwipes() {
        for rtl in [true, false] {
            let forward: CGFloat = rtl ? -1 : 1
            XCTAssertEqual(NoteSwipe.edge(for: 60 * forward, rtl: rtl, tablet: true), .leading)
            XCTAssertEqual(NoteSwipe.edge(for: -60 * forward, rtl: rtl, tablet: true), .trailing)
            XCTAssertEqual(NoteSwipe.edge(for: 60 * forward, rtl: rtl, tablet: false), .trailing)
            let swipe = NoteSwipe(width: 350, rtl: rtl, edge: .leading)
            XCTAssertEqual(swipe.tray, 138)
            XCTAssertFalse(swipe.accepts(horizontal: -50 * forward, vertical: 1))
            XCTAssertFalse(swipe.accepts(horizontal: 50 * forward, vertical: 80))
            XCTAssertTrue(swipe.accepts(horizontal: 50 * forward, vertical: 5))
            XCTAssertEqual(swipe.finish(33 * forward), .close)
            XCTAssertEqual(swipe.finish(34 * forward), .reveal)
            XCTAssertEqual(swipe.finish(-300 * forward), .close)
        }
    }

    func testOnlyAFullLeadingDragAtReleaseAppliesTheFirstAction() {
        for width: CGFloat in [240, 320, 416, 612] {
            let swipe = NoteSwipe(width: width, edge: .leading)
            let threshold = max(162, width * 0.66)
            XCTAssertEqual(swipe.finish(threshold - 1), .reveal)
            XCTAssertEqual(swipe.finish(threshold), .apply)
            XCTAssertEqual(swipe.finish(threshold, cancelled: true), .close)
            XCTAssertEqual(swipe.reveal(width * 2), width)
        }
    }

    func testClosingAnOpenLeadingTrayNeverCommitsAnOppositeSwipe() {
        let swipe = NoteSwipe(width: 350, open: true, edge: .leading)
        XCTAssertEqual(swipe.reveal(0), swipe.tray)
        XCTAssertEqual(swipe.finish(-10), .reveal)
        XCTAssertEqual(swipe.finish(-330), .close)
        XCTAssertEqual(swipe.finish(144), .reveal)
        XCTAssertEqual(swipe.finish(255, cancelled: true), .reveal)
        XCTAssertEqual(swipe.finish(255), .apply)
    }
}
