import XCTest

@MainActor
final class SyncPreferenceTests: XCTestCase {
    let app = XCUIApplication()

    func testFailedAutomaticGitDisableCanBeRetriedInsideSync() throws {
        let environment = ProcessInfo.processInfo.environment
        try XCTSkipUnless(environment["TOLARIA_OFFLINE_SYNC_FIXTURE"] == "1", "Requires disposable Git fixture")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_FAIL_FIRST_SETTINGS_WRITE"] = "1"
        app.launch()
        let toggle = openSync()
        XCTAssertEqual(toggle.value as? String, "1")
        toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
        let retry = app.buttons["git.automatic.retry"].firstMatch
        let offered = retry.waitForExistence(timeout: 5)
        capture("Automatic sync write failed")
        XCTAssertTrue(offered)
        XCTAssertFalse(app.buttons["git.sync"].firstMatch.isEnabled)
        retry.tap()
        XCTAssertTrue(retry.waitForNonExistence(timeout: 5))
        XCTAssertEqual(toggle.value as? String, "0")
        XCTAssertTrue(app.buttons["git.sync"].firstMatch.isEnabled)
        capture("Manual sync restored")
        app.terminate()
        app.launchEnvironment.removeValue(forKey: "TOLARIA_FAIL_FIRST_SETTINGS_WRITE")
        app.launch()
        XCTAssertEqual(openSync().value as? String, "0")
        capture("Manual sync after relaunch")
    }

    func testLoadFailureInSyncRetriesAfterSettingsAreRestored() throws {
        let environment = ProcessInfo.processInfo.environment
        try XCTSkipUnless(environment["TOLARIA_OFFLINE_SYNC_FIXTURE"] == "manual", "Requires manual Git fixture")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_FAIL_FIRST_SETTINGS_READ"] = "1"
        app.launch()
        let toggle = openSync()
        let retry = app.buttons["git.load.retry"].firstMatch
        capture("Sync with unreadable settings")
        XCTAssertTrue(retry.waitForExistence(timeout: 5))
        XCTAssertFalse(toggle.isEnabled)
        XCTAssertFalse(app.buttons["git.sync"].firstMatch.isEnabled)
        retry.tap()
        XCTAssertTrue(retry.waitForNonExistence(timeout: 5))
        XCTAssertTrue(toggle.isEnabled)
        XCTAssertEqual(toggle.value as? String, "0")
        XCTAssertTrue(app.buttons["git.sync"].firstMatch.isEnabled)
        capture("Recovered Git settings")
    }

    private func openSync() -> XCUIElement {
        let cloud = app.buttons["sync.status"].firstMatch
        XCTAssertTrue(cloud.waitForExistence(timeout: 20))
        cloud.tap()
        let toggle = app.switches["git.automatic"].firstMatch
        XCTAssertTrue(toggle.waitForExistence(timeout: 6))
        return toggle
    }

    private func capture(_ name: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }
}
