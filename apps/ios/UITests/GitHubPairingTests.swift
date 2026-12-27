import XCTest

@MainActor
final class GitHubPairingTests: XCTestCase {
    func testReturningFromGitHubShowsSearchWithoutAnotherCode() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchEnvironment["TOLARIA_TEST_GITHUB"] = "pair"
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let sync = app.navigationBars.buttons["sync.status"].firstMatch
        XCTAssertTrue(sync.waitForExistence(timeout: 20))
        sync.tap()
        let github = app.buttons["vault.github"].firstMatch
        XCTAssertTrue(github.waitForExistence(timeout: 8))
        github.tap()
        let signIn = app.buttons["github.sign-in"].firstMatch
        XCTAssertTrue(signIn.waitForExistence(timeout: 8))
        signIn.tap()
        let code = app.staticTexts["TEST-CODE"].firstMatch
        XCTAssertTrue(code.waitForExistence(timeout: 10))
        capture("Pairing")
        XCUIDevice.shared.press(.home)
        XCTAssertTrue(app.wait(for: .runningBackground, timeout: 8)
                      || app.state == .runningBackgroundSuspended)
        app.activate()
        XCTAssertTrue(app.buttons["github.repo.1"].firstMatch.waitForExistence(timeout: 18))
        XCTAssertFalse(code.exists)
        XCTAssertTrue(app.searchFields.firstMatch.exists)
        capture("Repositories after returning")
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
