import XCTest

@MainActor
final class FlagRetryTests: XCTestCase {
    let app = XCUIApplication()

    func testFailedOrganizeCanBeRetriedAndUndoneOnce() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_FAIL_FIRST_FLAG_WRITE"] = "1"
        app.launch()
        let notes = NSPredicate(format: "identifier BEGINSWITH 'note.' AND identifier ENDSWITH '.md'")
        let first = app.buttons.matching(notes).firstMatch
        XCTAssertTrue(first.waitForExistence(timeout: 20))
        let identifier = first.identifier
        let row = app.buttons[identifier].firstMatch
        let title = try XCTUnwrap(row.label.split(separator: ",").first).description
        capture("Original Inbox")
        row.swipeLeft(velocity: .fast)
        let action = app.buttons["Mark as Organized"].firstMatch
        if action.exists, action.isHittable { action.tap() }
        let retry = app.alerts.buttons["Retry"].firstMatch
        let offered = retry.waitForExistence(timeout: 6)
        capture("Failed write")
        XCTAssertTrue(offered)
        XCTAssertTrue(row.exists)
        retry.tap()
        let undo = app.buttons["workspace.undo"].firstMatch
        XCTAssertTrue(undo.waitForExistence(timeout: 6))
        XCTAssertFalse(row.exists)
        capture("Successful retry")
        undo.tap()
        XCTAssertTrue(row.waitForExistence(timeout: 6))
        XCTAssertTrue(row.label.hasPrefix(title))
        XCTAssertTrue(undo.waitForNonExistence(timeout: 4))
        app.terminate()
        app.launchEnvironment.removeValue(forKey: "TOLARIA_FAIL_FIRST_FLAG_WRITE")
        app.launch()
        XCTAssertTrue(row.waitForExistence(timeout: 20))
        XCTAssertTrue(row.label.hasPrefix(title))
        XCTAssertEqual(app.buttons.matching(identifier: identifier).count, 1)
        capture("Restored Inbox")
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
