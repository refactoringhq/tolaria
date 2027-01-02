import XCTest
@testable import TolariaCore

final class ReadRetryTests: XCTestCase {
    func testRetryBackLeavesTheForwardJourneyIntact() {
        var history = sample
        let retry = ReadRetry(vault: "desk", path: "B.md", backward: true)
        retry.resume(in: history, open: { _ in XCTFail("Unexpected fresh visit") }, travel: { backward in
            XCTAssertTrue(backward)
            _ = history.back()
        })
        XCTAssertEqual(history.current, Location(scope: .archive, path: "B.md"))
        XCTAssertEqual(history.nextNote, "C.md")
    }

    func testRetryForwardKeepsTheNextDestinationAndRejectsStaleRetries() {
        var history = sample
        _ = history.back()
        _ = history.back()
        let retry = ReadRetry(vault: "desk", path: "B.md", backward: false)
        retry.resume(in: history, open: { _ in XCTFail("Unexpected fresh visit") }, travel: { backward in
            XCTAssertFalse(backward)
            _ = history.forward()
        })
        XCTAssertEqual(history.nextNote, "C.md")
        retry.resume(in: history, open: { _ in XCTFail("Unexpected visit") }, travel: { _ in
            XCTFail("History changed")
        })
    }

    func testExplicitSelectionPreservesTheVisitInsteadOfUsingNavigationHistory() {
        let visit = QuickFindVisit()
        let retry = ReadRetry(vault: "desk", path: "B.md", backward: nil, visit: visit)
        var value: QuickFindVisit?
        retry.resume(in: sample, open: { value = $0 }, travel: { _ in XCTFail("Unexpected move") })
        XCTAssertEqual(value, visit)
    }

    func testRetryAfterLongPressBackStillUsesTheRequestedVisit() {
        var history = sample
        let retry = ReadRetry(vault: "desk", path: "A.md", backward: true, steps: 2)
        retry.resume(in: history, open: { _ in XCTFail("New visit") }, travel: { backward in
            XCTAssertTrue(backward)
            _ = history.back(steps: retry.steps)
        })
        XCTAssertEqual(history.current?.path, "A.md")
        XCTAssertEqual(history.nextNote, "B.md")
        retry.resume(in: history, open: { _ in XCTFail("New visit") }, travel: { _ in XCTFail("Stale target") })
    }

    private var sample: NavigationHistory {
        var history = NavigationHistory()
        history.visit(Location(scope: .inbox, path: "A.md"))
        history.visit(Location(scope: .archive, path: "B.md"))
        history.visit(Location(scope: .all, path: "C.md"))
        return history
    }
}
