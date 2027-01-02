import XCTest

@MainActor
final class GitPulseFlowTests: XCTestCase {
    let app = XCUIApplication()

    /// The disposable checkout has one changed file in HEAD and a different worktree version.
    func testPulseOpensTheCommittedRevisionWithoutIncludingUncommittedText() throws {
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
        XCTAssertTrue(app.staticTexts["First harbor"].firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Second harbor"].firstMatch.exists)
        XCTAssertFalse(app.staticTexts["Work in progress"].firstMatch.exists)
        capture("Committed versions")
    }

    private func capture(_ name: String) {
        let photo = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        photo.name = name
        photo.lifetime = .keepAlways
        add(photo)
    }
}
