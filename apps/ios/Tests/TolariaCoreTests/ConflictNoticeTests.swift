import XCTest
@testable import TolariaCore

final class ConflictNoticeTests: XCTestCase {
    func testOnlyNewConflictsProduceNotices() {
        var notices = ConflictNotices()
        XCTAssertNil(notices.pending)
        notices.received(in: "harbor", reviewing: true)
        XCTAssertNil(notices.pending)
        notices.received(in: "harbor", reviewing: false)
        XCTAssertNil(notices.pending)
        notices.resolved(in: "harbor")
        notices.received(in: "harbor", reviewing: false)
        XCTAssertEqual(notices.pending?.vaultID, "harbor")
    }

    func testDismissingDoesNotResolveOrRepeatAnExistingConflict() throws {
        var notices = ConflictNotices()
        notices.received(in: "harbor", reviewing: false)
        let first = try XCTUnwrap(notices.pending)
        XCTAssertTrue(notices.dismiss(first))
        notices.received(in: "harbor", reviewing: false)
        XCTAssertNil(notices.pending)
        notices.resolved(in: "harbor")
        notices.received(in: "harbor", reviewing: false)
        XCTAssertNotNil(notices.pending)
        XCTAssertNotEqual(notices.pending, first)
        XCTAssertFalse(notices.dismiss(first))
        XCTAssertEqual(notices.pending?.vaultID, "harbor")
    }

    func testSwitchOrReviewClosesOnlyTheCurrentNotice() throws {
        var notices = ConflictNotices()
        notices.received(in: "harbor", reviewing: false)
        let first = try XCTUnwrap(notices.pending)
        notices.hide()
        XCTAssertNil(notices.pending)
        notices.received(in: "studio", reviewing: false)
        notices.resolved(in: "harbor")
        XCTAssertFalse(notices.dismiss(first))
        XCTAssertEqual(notices.pending?.vaultID, "studio")
        notices.resolved(in: "studio")
        XCTAssertNil(notices.pending)
    }
}
