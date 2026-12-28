import XCTest

@MainActor
final class GitHubPairingTests: XCTestCase {
    private let app = XCUIApplication()

    private func start(_ scenario: String) {
        continueAfterFailure = false
        app.launchEnvironment["TOLARIA_TEST_GITHUB"] = scenario
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        app.showSidebarSync().tap()
        let github = app.buttons["vault.github"].firstMatch
        XCTAssertTrue(github.waitForExistence(timeout: 8))
        github.tap()
        let signIn = app.buttons["github.sign-in"].firstMatch
        XCTAssertTrue(signIn.waitForExistence(timeout: 8))
        signIn.tap()
        XCTAssertTrue(code.waitForExistence(timeout: 10))
    }

    private var code: XCUIElement { app.staticTexts["TEST-CODE"].firstMatch }

    func testReturningFromGitHubShowsSearchWithoutAnotherCode() {
        start("pair")
        capture("Pairing")
        switchApps()
        expectRepositories()
    }

    func testApprovedCodeDisappearsWhileOfflineAndRetryFinishesSignIn() {
        start("pairInterrupted")
        expectInterruption("Interrupted after approval")
        XCTAssertFalse(code.exists)
        XCTAssertFalse(app.links["Open GitHub"].firstMatch.exists)
        app.buttons["github.recheck"].firstMatch.tap()
        expectRepositories()
    }

    func testOfflineBeforeApprovalKeepsTheOriginalCodeAndResumes() {
        start("pairOffline")
        expectInterruption("Interrupted before approval")
        XCTAssertTrue(code.exists)
        switchApps()
        expectRepositories()
    }

    private func expectInterruption(_ title: String) {
        let warning = app.staticTexts["Could not connect to GitHub. Check your connection and retry."].firstMatch
        let visible = warning.waitForExistence(timeout: 9)
        capture(title)
        XCTAssertTrue(visible)
    }

    private func switchApps() {
        XCUIDevice.shared.press(.home)
        XCTAssertTrue(app.wait(for: .runningBackground, timeout: 8)
                      || app.state == .runningBackgroundSuspended)
        app.activate()
    }

    private func expectRepositories() {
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
