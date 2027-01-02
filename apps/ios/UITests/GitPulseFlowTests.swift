import XCTest

@MainActor
final class GitPulseFlowTests: XCTestCase {
    let app = XCUIApplication()

    /// The disposable checkout has one changed file in HEAD and a different worktree version.
    func testPulseOpensTheCommittedRevisionWithoutIncludingUncommittedText() throws {
        try openCommittedNote()
        XCTAssertTrue(app.staticTexts["First harbor"].firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Second harbor"].firstMatch.exists)
        XCTAssertFalse(app.staticTexts["Work in progress"].firstMatch.exists)
        capture("Committed versions")
    }

    func testRestoreConfirmedRevisionAsALocalEdit() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_OFFLINE_PULSE_RESTORE"] == "1")
        try openCommittedNote()
        let restore = app.buttons["pulse.restore"].firstMatch
        XCTAssertTrue(restore.wait(for: \.isHittable, toEqual: true, timeout: 8))
        restore.tap()
        let prompt = app.alerts.firstMatch
        XCTAssertTrue(prompt.waitForExistence(timeout: 8))
        capture("Confirm local restore")
        prompt.buttons["Cancel"].tap()
        XCTAssertTrue(restore.wait(for: \.isHittable, toEqual: true, timeout: 5))
        restore.tap()
        XCTAssertTrue(prompt.waitForExistence(timeout: 8))
        prompt.buttons["Restore"].tap()
        XCTAssertTrue(app.staticTexts["pulse.restored"].firstMatch.waitForExistence(timeout: 15))
        capture("Restored without committing")
    }

    private func openCommittedNote() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_OFFLINE_PULSE_FIXTURE"] == "1")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        app.showVaultSidebar()
        app.buttons["sidebar.settings"].firstMatch.tap()
        let sync = app.buttons["settings.sync"].firstMatch
        XCTAssertTrue(sync.wait(for: \.isHittable, toEqual: true, timeout: 6))
        sync.tap()
        let pulse = app.buttons["git.pulse"].firstMatch
        for _ in 0..<3 where !pulse.isHittable { app.swipeUp() }
        XCTAssertTrue(pulse.wait(for: \.isHittable, toEqual: true, timeout: 5))
        pulse.tap()
        let history = app.buttons.matching(identifier: "pulse.commit")
        XCTAssertTrue(history.firstMatch.waitForExistence(timeout: 6))
        XCTAssertEqual(history.count, 2)
        capture("Local commits")
        history.firstMatch.tap()
        let file = app.buttons["pulse.file"].firstMatch
        XCTAssertTrue(file.waitForExistence(timeout: 5))
        file.tap()
    }

    private func capture(_ name: String) {
        let photo = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        photo.name = name
        photo.lifetime = .keepAlways
        add(photo)
    }
}
