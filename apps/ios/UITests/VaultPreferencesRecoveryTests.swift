import XCTest

@MainActor
final class VaultPreferencesRecoveryTests: XCTestCase {
    let app = XCUIApplication()

    override func setUpWithError() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_UNREADABLE_PREFERENCES"] == "1",
                          "Requires a disposable vault with an unreadable settings origin")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(app.alerts.firstMatch.waitForExistence(timeout: 20))
    }

    func testRetryAfterFailedImportKeepsTheOriginalErrorRecoverable() {
        capture("Read failure")
        let retry = app.alerts.buttons["Retry"].firstMatch
        XCTAssertTrue(retry.exists)
        retry.tap()
        let done = app.alerts.buttons["Done"].firstMatch
        XCTAssertTrue(done.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCTAssertTrue(retry.exists)
        done.tap()
        XCTAssertTrue(app.buttons["note.Plans.md"].firstMatch.wait(for: \.isHittable, toEqual: true, timeout: 6))
    }

    func testListCustomizationDoesNotOfferEmptyFieldsAfterDismissingFailure() {
        app.alerts.buttons["Done"].firstMatch.tap()
        app.buttons["library.more"].firstMatch.tap()
        app.buttons["library.customize"].firstMatch.tap()
        checkRecovery("Customize list", unavailable: "primaryList.fields")
        app.buttons["Cancel"].firstMatch.tap()
        XCTAssertTrue(app.buttons["note.Plans.md"].firstMatch.wait(for: \.isHittable, toEqual: true, timeout: 6))
    }

    func testSettingsDoesNotOfferAnInventedWidthAfterDismissingFailure() {
        app.alerts.buttons["Done"].firstMatch.tap()
        app.showVaultSidebar()
        app.buttons["sidebar.settings"].firstMatch.tap()
        checkRecovery("Settings", unavailable: "settings.noteWidth.default")
        XCTAssertTrue(app.switches["settings.autoRename"].firstMatch.isEnabled)
    }

    private func checkRecovery(_ name: String, unavailable: String) {
        let retry = app.buttons["vaultPreferences.retry"].firstMatch
        let available = retry.wait(for: \.isHittable, toEqual: true, timeout: 5)
        capture(name)
        XCTAssertTrue(available)
        XCTAssertFalse(app.descendants(matching: .any)[unavailable].firstMatch.exists)
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
