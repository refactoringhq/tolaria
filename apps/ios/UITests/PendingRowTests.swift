import XCTest

@MainActor
final class PendingRowTests: XCTestCase {
    let app = XCUIApplication()

    func testOrganizeDisappearsBeforePersistenceAndRollsBackOnFailure() throws {
        continueAfterFailure = false
        guard let tag = ProcessInfo.processInfo.environment["TOLARIA_BULK_FIXTURE"] else {
            throw XCTSkip("Requires an isolated Inbox with two disposable notes")
        }
        let target = app.buttons["note.QA Bulk \(tag) A.md"].firstMatch
        let other = app.buttons["note.QA Bulk \(tag) B.md"].firstMatch
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_HOLD_READ_PATH"] = "QA Bulk \(tag) B.md"
        app.launchEnvironment["TOLARIA_FAIL_FIRST_FLAG_WRITE"] = "1"
        app.launch()
        XCTAssertTrue(target.waitForExistence(timeout: 20))
        other.tap()
        let cancel = app.buttons["note.read.cancel"].firstMatch
        XCTAssertTrue(cancel.waitForExistence(timeout: 3))
        target.swipeLeft(velocity: .fast)
        let organize = app.buttons["Mark as Organized"].firstMatch
        if organize.exists, organize.isHittable { organize.tap() }
        let hidden = target.waitForNonExistence(timeout: 2)
        capture("Inbox before the read finishes")
        XCTAssertTrue(cancel.exists)
        XCTAssertTrue(hidden)
        XCTAssertFalse(app.buttons["workspace.undo"].firstMatch.exists)
        cancel.tap()
        let retry = app.alerts.buttons["Retry"].firstMatch
        XCTAssertTrue(retry.waitForExistence(timeout: 6))
        XCTAssertTrue(target.exists && other.exists)
        capture("Only the failed row returns")
        retry.tap()
        let undo = app.buttons["workspace.undo"].firstMatch
        XCTAssertTrue(undo.waitForExistence(timeout: 6))
        XCTAssertFalse(target.exists)
        XCTAssertTrue(other.exists)
        capture("Committed after Retry")
        undo.tap()
        XCTAssertTrue(target.waitForExistence(timeout: 6))
        app.terminate()
        app.launch()
        XCTAssertTrue(target.waitForExistence(timeout: 20))
        XCTAssertTrue(other.exists)
        capture("Undo survives relaunch")
    }

    func testTwoFavoriteTapsDuringTheSameReadPersistInOrder() throws {
        try toggleTwice()
    }

    func testBothTapsSurviveRetryAfterCommit() throws {
        try toggleTwice(interruption: "TOLARIA_FAIL_FIRST_LIST_REFRESH")
    }

    func testBothTapsSurviveRetryBeforeCommit() throws {
        try toggleTwice(interruption: "TOLARIA_FAIL_FIRST_FLAG_WRITE")
    }

    func testDismissingRefreshFailureKeepsTheLaterTap() throws {
        try toggleTwice(interruption: "TOLARIA_FAIL_FIRST_LIST_REFRESH", dismiss: true)
    }

    func testIncomingLinkWaitsForBothFavoriteChangesAndRecovery() throws {
        try toggleTwice(interruption: "TOLARIA_FAIL_FIRST_LIST_REFRESH", link: true)
    }

    private func toggleTwice(interruption: String? = nil, dismiss: Bool = false, link: Bool = false) throws {
        continueAfterFailure = false
        if let interruption { app.launchEnvironment[interruption] = "1" }
        guard let tag = ProcessInfo.processInfo.environment["TOLARIA_BULK_FIXTURE"] else {
            throw XCTSkip("Requires an isolated Inbox with two disposable notes")
        }
        let target = app.buttons["note.QA Bulk \(tag) A.md"].firstMatch
        let other = app.buttons["note.QA Bulk \(tag) B.md"].firstMatch
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_HOLD_READ_PATH"] = "QA Bulk \(tag) B.md"
        app.launch()
        XCTAssertTrue(target.waitForExistence(timeout: 20))
        other.tap()
        let cancel = app.buttons["note.read.cancel"].firstMatch
        XCTAssertTrue(cancel.waitForExistence(timeout: 3))
        reveal(target, "Add to Favorites").tap()
        reveal(target, "Remove from Favorites").tap()
        XCTAssertTrue(cancel.exists)
        cancel.tap()
        XCTAssertTrue(cancel.waitForNonExistence(timeout: 3))
        if interruption != nil {
            let decision = app.alerts.buttons[dismiss ? "Done" : "Retry"].firstMatch
            XCTAssertTrue(decision.waitForExistence(timeout: 5))
            capture("Interrupted favorite write")
            if link { try holdLink(behind: decision) }
            decision.tap()
        }
        if link {
            let name = app.buttons["editor-filename-action"].firstMatch
            XCTAssertTrue(name.wait(for: \.label, toEqual: "Field.md", timeout: 14))
            capture("Incoming link after both taps")
        } else {
            checkHistory(target)
        }
        app.terminate()
        app.launch()
        XCTAssertTrue(target.waitForExistence(timeout: 20))
        _ = reveal(target, "Add to Favorites")
    }

    private func holdLink(behind decision: XCUIElement) throws {
        XCUIDevice.shared.system.open(try XCTUnwrap(URL(string: "tolaria://harbor/Field.md")))
        let progress = app.buttons["note.read.cancel"].firstMatch
        XCTAssertFalse(progress.waitForExistence(timeout: 1.5))
        XCTAssertTrue(decision.isHittable)
        capture("Incoming link waits for Retry")
    }

    private func checkHistory(_ target: XCUIElement) {
        undo()
        _ = reveal(target, "Remove from Favorites")
        capture("Undo restored the first tap")
        dismissSwipe(target)
        undo()
        _ = reveal(target, "Add to Favorites")
        capture("Second Undo restored the original row")
    }

    private func reveal(_ row: XCUIElement, _ action: String) -> XCUIElement {
        let start = row.coordinate(withNormalizedOffset: CGVector(dx: 0.85, dy: 0.5))
        let end = row.coordinate(withNormalizedOffset: CGVector(dx: 0.43, dy: 0.5))
        start.press(forDuration: 0.05, thenDragTo: end, withVelocity: .default, thenHoldForDuration: 0.15)
        let button = app.buttons[action].firstMatch
        let visible = button.exists || button.waitForExistence(timeout: 1.5)
        if !visible { capture("Swipe actions expecting " + action) }
        XCTAssertTrue(visible, action)
        return button
    }

    private func dismissSwipe(_ row: XCUIElement) {
        row.coordinate(withNormalizedOffset: CGVector(dx: 0.15, dy: 0.5)).tap()
    }

    private func undo() {
        app.buttons["library.more"].firstMatch.tap()
        let button = app.buttons["Undo"].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 4))
        XCTAssertTrue(button.isEnabled)
        button.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
