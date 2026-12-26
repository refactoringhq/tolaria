import XCTest

@MainActor
final class IndependentRowTests: XCTestCase {
    let app = XCUIApplication()

    func testOtherNoteSavesBeforeSlowReadFailsAndUndoRestoresOnlyThatNote() throws {
        continueAfterFailure = false
        guard let tag = ProcessInfo.processInfo.environment["TOLARIA_BULK_FIXTURE"] else {
            throw XCTSkip("Requires two disposable Inbox notes")
        }
        let first = "QA Bulk \(tag) A.md"
        let second = "QA Bulk \(tag) B.md"
        let slow = app.buttons["note." + first].firstMatch
        let fast = app.buttons["note." + second].firstMatch
        let undo = app.buttons["workspace.undo"].firstMatch
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_DELAYED_FLAG_FAILURE_PATH"] = first
        app.launch()
        XCTAssertTrue(slow.waitForExistence(timeout: 20))
        organize(slow)
        XCTAssertFalse(undo.exists)
        organize(fast)
        XCTAssertTrue(undo.waitForExistence(timeout: 3))
        XCTAssertFalse(undo.isEnabled)
        capture("Other note saved while the first read is pending")
        let done = app.alerts.buttons["Done"].firstMatch
        XCTAssertTrue(done.waitForExistence(timeout: 12))
        XCTAssertTrue(slow.exists)
        XCTAssertFalse(fast.exists)
        capture("Only the delayed note rolls back")
        done.tap()
        app.terminate()
        app.launch()
        XCTAssertTrue(slow.waitForExistence(timeout: 20))
        XCTAssertFalse(fast.exists)
        capture("The independent save survives relaunch")
        app.buttons["library.more"].firstMatch.tap()
        let action = app.buttons["Undo"].firstMatch
        XCTAssertTrue(action.waitForExistence(timeout: 4))
        action.tap()
        XCTAssertTrue(fast.waitForExistence(timeout: 6))
        XCTAssertTrue(slow.exists)
        capture("Undo restores the second note")
    }

    private func organize(_ row: XCUIElement) {
        XCTAssertTrue(row.waitForExistence(timeout: 4))
        row.swipeLeft(velocity: .fast)
        let button = app.buttons["Mark as Organized"].firstMatch
        if button.exists && button.isHittable { button.tap() }
        XCTAssertTrue(row.waitForNonExistence(timeout: 2))
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
