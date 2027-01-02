import XCTest
@testable import TolariaCore

final class NoteSwipeTests: XCTestCase {
    func testTrailingActionNeverDeletesAndFilingStaysOnThePhoneTrayOnly() {
        let phone = NoteSwipe(width: 350)
        let tablet = NoteSwipe(width: 350, tablet: true)
        XCTAssertEqual(phone.trailingAction(inbox: true, archived: false), .organize)
        XCTAssertEqual(phone.trailingAction(inbox: false, archived: false), .archive)
        XCTAssertEqual(phone.trailingAction(inbox: false, archived: true), .restore)
        for inbox in [true, false] {
            XCTAssertEqual(tablet.trailingAction(inbox: inbox, archived: false), .archive)
            XCTAssertEqual(tablet.trailingAction(inbox: inbox, archived: true), .restore)
        }
    }

    func testBothTabletTraysMatchAtRevealAndCommitInEitherWritingDirection() {
        for rtl in [true, false] {
            let sign: CGFloat = rtl ? 1 : -1
            for width: CGFloat in [240, 350, 612] {
                let trailing = NoteSwipe(width: width, rtl: rtl, tablet: true)
                let leading = NoteSwipe(width: width, rtl: rtl, edge: .leading, tablet: true)
                XCTAssertEqual(trailing.tray, leading.tray)
                let threshold = max(162, width * 0.66)
                XCTAssertEqual(trailing.finish(33 * sign), .close)
                XCTAssertEqual(trailing.finish(34 * sign), .reveal)
                XCTAssertEqual(trailing.finish((threshold - 1) * sign), .reveal)
                XCTAssertEqual(trailing.finish(threshold * sign), .apply)
                XCTAssertEqual(trailing.finish(threshold * sign, cancelled: true), .close)
            }
        }
    }

    func testReleaseNeedsSixtyEightPercentOfThisRowInTheTrailingDirection() {
        for width: CGFloat in [300, 375, 402, 612, 1_024] {
            for rtl in [true, false] {
                let swipe = NoteSwipe(width: width, rtl: rtl)
                let end = width * 0.68 * (rtl ? 1 : -1)
                XCTAssertEqual(swipe.finish(end * 0.999), .reveal)
                XCTAssertEqual(swipe.finish(end), .apply)
                XCTAssertEqual(swipe.finish(end * 1.4), .apply)
                XCTAssertEqual(swipe.finish(-end), .close)
                XCTAssertEqual(swipe.finish(end, cancelled: true), .close)
                XCTAssertEqual(swipe.finish(0), .close)
            }
        }
        XCTAssertEqual(NoteSwipe(width: 0).finish(-500), .close)
    }

    func testPartialRevealAndRetreatUseTheReleaseDistanceNotTheFarthestPoint() {
        let swipe = NoteSwipe(width: 350)
        XCTAssertFalse(swipe.accepts(horizontal: -1, vertical: 30))
        XCTAssertFalse(swipe.accepts(horizontal: -20, vertical: 19))
        XCTAssertFalse(swipe.accepts(horizontal: 100, vertical: 4))
        XCTAssertTrue(swipe.accepts(horizontal: -100, vertical: 5))
        XCTAssertEqual(swipe.finish(-32), .close)
        XCTAssertEqual(swipe.finish(-150), .reveal)
        XCTAssertTrue(swipe.armed(-251))
        XCTAssertFalse(swipe.armed(-120))
        XCTAssertEqual(swipe.finish(-120), .reveal)
        XCTAssertEqual(swipe.reveal(-900), 350)
    }

    func testExposedButtonsNeverCountTowardTheCommitDistance() {
        let swipe = NoteSwipe(width: 320, open: true)
        XCTAssertTrue(swipe.accepts(horizontal: 100, vertical: 2))
        XCTAssertEqual(swipe.finish(-15), .reveal)
        XCTAssertEqual(swipe.finish(114), .close)
        XCTAssertEqual(swipe.finish(-290, cancelled: true), .reveal)
        XCTAssertEqual(swipe.finish(-260), .apply)
        XCTAssertEqual(swipe.reveal(440), 0)
        XCTAssertGreaterThanOrEqual(swipe.tray, 3 * 44)
    }

    func testConfirmationFillsOnlyTheMissingSlotAndKeepsTheRealCount() throws {
        let date = Date()
        let rows = ["a", "b", "c"].map { Note(path: $0 + ".md", source: "# " + $0, modified: date) }
        let day = NoteDay(date: date, notes: rows)
        let hold = try XCTUnwrap(SwipeReceipt(note: rows[1], days: [day]))
        let remaining = NoteDay(date: date, notes: [rows[0], rows[2]])
        let visible = hold.display(in: [remaining])
        XCTAssertEqual(visible.first?.notes, rows)
        XCTAssertEqual(visible.first?.count, 2)
        XCTAssertEqual(hold.display(in: [day]).first?.notes, rows)
        let replacement = Note(path: "b.md", source: "# new", modified: date)
        let moved = NoteDay(date: nil, notes: [replacement])
        XCTAssertEqual(hold.display(in: [moved]).flatMap(\.notes), [replacement])
        XCTAssertNil(SwipeReceipt(note: rows[1], days: [remaining]))
    }

    func testAdjacentSwipesKeepTheirOrderEvenWhenADayIsRemoved() throws {
        let date = Date()
        let first = Note(path: "first.md", source: "First", modified: date)
        let last = Note(path: "last.md", source: "Last", modified: date)
        let one = NoteDay(date: date, notes: [first])
        let two = NoteDay(date: date.addingTimeInterval(-86_400), notes: [last])
        let older = try XCTUnwrap(SwipeReceipt(note: last, days: [one, two]))
        let newer = try XCTUnwrap(SwipeReceipt(note: first, days: [one]))
        let held = older.display(in: newer.display(in: []))
        XCTAssertEqual(held.flatMap(\.notes), [first, last])
        XCTAssertEqual(held.map(\.count), [0, 0])
    }
}
