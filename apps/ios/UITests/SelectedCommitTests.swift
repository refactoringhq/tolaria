import XCTest

@MainActor
final class SelectedCommitTests: XCTestCase {
    let app = XCUIApplication()

    /// Isolated offline checkout only. AutoGit off and exactly two changed files.
    func testCommitOnlyOneReviewedFileAndInspectTheRemainingChange() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_SELECTED_COMMIT_FIXTURE"] == "1")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        app.showVaultSidebar()
        tap("sidebar.settings")
        tap("settings.sync")
        tap("git.changes")
        let local = app.buttons["git.commit.local"].firstMatch
        let publish = app.buttons["git.commit.sync"].firstMatch
        XCTAssertTrue(publish.waitForExistence(timeout: 6))
        XCTAssertTrue(publish.isEnabled)
        capture("Two changes to review")
        tap("git.commit.toggleAll")
        XCTAssertFalse(local.isEnabled)
        tap("git.commit.file.Harbor.md")
        XCTAssertTrue(local.isEnabled)
        XCTAssertFalse(publish.isEnabled)
        tap("git.commit.preview.Harbor.md")
        XCTAssertTrue(app.staticTexts["First harbor"].firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Second harbor"].firstMatch.exists)
        capture("Reviewed working copy")
        app.navigationBars.buttons.firstMatch.tap()
        XCTAssertTrue(local.wait(for: \.isHittable, toEqual: true, timeout: 5))
        capture("Only Harbor selected")
        local.tap()
        XCTAssertTrue(local.waitForNonExistence(timeout: 5))
        tap("git.changes")
        XCTAssertTrue(app.buttons["git.commit.file.Inland.md"].firstMatch.waitForExistence(timeout: 6))
        XCTAssertFalse(app.buttons["git.commit.file.Harbor.md"].firstMatch.exists)
        capture("Other edits remain")
    }

    private func tap(_ id: String) {
        let control = app.buttons[id].firstMatch
        XCTAssertTrue(control.waitForExistence(timeout: 8), id)
        for _ in 0..<3 where !control.isHittable { app.swipeUp() }
        XCTAssertTrue(control.wait(for: \.isHittable, toEqual: true, timeout: 5), id)
        control.tap()
    }

    private func capture(_ name: String) {
        let photo = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        photo.name = name
        photo.lifetime = .keepAlways
        add(photo)
    }
}
