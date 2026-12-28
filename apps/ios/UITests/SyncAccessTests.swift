import XCTest

/// Use two disposable vaults with pending edits and saved access failures.
/// The linked folder must be a writable local Files fixture. Git stays manual.
@MainActor
final class SyncAccessTests: XCTestCase {
    let app = XCUIApplication()

    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_SYNC_ACCESS"] == "1")
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_TEST_GITHUB"] = "pair"
        app.launch()
    }

    func testGitHubSignInIsReachableFromThePausedVault() {
        let message = "Sign in to GitHub again to resume syncing."
        let sync = app.showSidebarSync()
        let status = sync.value as? String
        sync.tap()
        let account = app.buttons["GitHub"].firstMatch
        XCTAssertTrue(account.waitForExistence(timeout: 8))
        capture("GitHub sync")
        XCTAssertEqual(status, message)
        XCTAssertTrue(app.staticTexts[message].firstMatch.exists)
        XCTAssertTrue(app.staticTexts["example/tolaria-sample439"].firstMatch.exists)
        XCTAssertTrue(account.isHittable)
        XCTAssertLessThan(account.frame.midY, app.buttons["git.sync"].firstMatch.frame.midY)
        account.tap()
        XCTAssertTrue(app.buttons["github.sign-in"].firstMatch.waitForExistence(timeout: 8))
        capture("GitHub sign in")
        app.buttons["github.sign-in"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["TEST-CODE"].firstMatch.waitForExistence(timeout: 10))
        XCUIDevice.shared.press(.home)
        app.activate()
        XCTAssertTrue(app.buttons["github.repo.1"].firstMatch.waitForExistence(timeout: 20))
        app.navigationBars["GitHub"].buttons.firstMatch.tap()
        let retry = app.buttons["git.sync"].firstMatch
        XCTAssertTrue(retry.waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["Local changes are waiting to sync"].firstMatch.waitForExistence(timeout: 6))
        XCTAssertFalse(app.staticTexts[message].exists)
        capture("GitHub ready for retry")
    }

    func testFolderWarningSurvivesTypingUntilWriteback() throws {
        let message = "The linked folder is unavailable. Your changes are safe on this device. "
            + "Restore access in Files, then retry syncing."
        let row = app.buttons["note.Aster.md"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 20))
        row.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        XCTAssertTrue(try XCTUnwrap(editor.value as? String).contains("Coastal meadow."))
        editor.tap()
        editor.typeKey(.downArrow, modifierFlags: .command)
        editor.typeText(" Blue sky.")
        XCTAssertTrue(try XCTUnwrap(editor.value as? String).contains("Coastal meadow. Blue sky."))
        app.buttons["note.done"].firstMatch.tap()
        if UIDevice.current.userInterfaceIdiom == .phone { app.navigationBars.buttons.firstMatch.tap() }
        let sync = app.showSidebarSync()
        let status = sync.value as? String
        capture("Folder sidebar")
        sync.tap()
        let retry = app.buttons["Sync now"].firstMatch
        XCTAssertTrue(retry.waitForExistence(timeout: 8))
        capture("Folder sync")
        XCTAssertTrue(retry.isHittable)
        let automatic = NSPredicate(format: "label CONTAINS %@", "saved back automatically")
        XCTAssertFalse(app.staticTexts.matching(automatic).firstMatch.exists)
        XCTAssertEqual(status, message)
        XCTAssertTrue(app.staticTexts[message].firstMatch.exists)
        retry.tap()
        XCTAssertTrue(app.staticTexts["Saved to folder"].firstMatch.waitForExistence(timeout: 45))
        XCTAssertFalse(app.staticTexts[message].exists)
        capture("Folder saved")
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
