import XCTest

/// Opt in only on a fresh disposable simulator with the starter vault.
/// The host separately verifies the checkout, shallow boundary and sync receipt.
@MainActor
final class PublicGitHubTests: XCTestCase {
    private let app = XCUIApplication()
    private var sync: XCUIElement { app.navigationBars.buttons["sync.status"].firstMatch }
    private var readme: XCUIElement { app.buttons["note.README.md"].firstMatch }

    func testAnonymousCloneFetchReuseAndRestart() throws {
        let environment = ProcessInfo.processInfo.environment
        try XCTSkipUnless(environment["TOLARIA_PUBLIC_GITHUB_TEST"] == "fresh-simulator")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(sync.waitForExistence(timeout: 20))
        XCTAssertFalse(readme.exists)
        sync.tap()
        openRepository("https://github.com/octocat/Spoon-Knife", step: "Public URL")
        capture("Public checkout")
        sync.tap()
        let fetch = app.buttons["git.sync"].firstMatch
        XCTAssertTrue(fetch.waitForExistence(timeout: 10))
        XCTAssertTrue(fetch.isEnabled)
        capture("Manual sync")
        fetch.tap()
        let status = app.staticTexts["Synced"].firstMatch
        XCTAssertTrue(status.waitForExistence(timeout: 30))
        XCTAssertTrue(fetch.wait(for: \.isHittable, toEqual: true, timeout: 10))
        capture("After fetch")
        app.buttons["Manage vaults"].firstMatch.tap()
        openRepository("https://github.com/OCTOCAT/spoon-knife.git", step: "Same repository")
        app.terminate()
        app.launch()
        XCTAssertTrue(readme.waitForExistence(timeout: 20))
        capture("After relaunch")
        readme.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 10))
        XCTAssertTrue((editor.value as? String)?.contains("Well hello there!") == true)
        capture("Public README")
    }

    func testPullFreshRevisionIntoOpenNote() throws {
        let environment = ProcessInfo.processInfo.environment
        try XCTSkipUnless(environment["TOLARIA_PUBLIC_GITHUB_TEST"] == "previous-public-revision")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(readme.waitForExistence(timeout: 20))
        readme.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 10))
        XCTAssertTrue((editor.value as? String)?.contains("Fork a Repo") == true)
        capture("Previous README")
        let start = editor.coordinate(withNormalizedOffset: CGVector(dx: 0.55, dy: 0.22))
        let end = editor.coordinate(withNormalizedOffset: CGVector(dx: 0.55, dy: 0.86))
        start.press(forDuration: 0.06, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.25)
        let updated = NSPredicate(format: "value CONTAINS %@", "Forking Projects")
        let loaded = expectation(for: updated, evaluatedWith: editor)
        let result = XCTWaiter.wait(for: [loaded], timeout: 35)
        capture("After pull")
        XCTAssertEqual(result, .completed)
        XCTAssertFalse((editor.value as? String)?.contains("Fork a Repo") == true)
        app.terminate()
        app.launch()
        XCTAssertTrue(readme.waitForExistence(timeout: 20))
        readme.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 10))
        XCTAssertTrue((editor.value as? String)?.contains("Forking Projects") == true)
        capture("Relaunched update")
    }

    private func openRepository(_ address: String, step: String) {
        let github = app.buttons["vault.github"].firstMatch
        XCTAssertTrue(github.waitForExistence(timeout: 8))
        github.tap()
        let field = app.textFields["github.url"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["github.sign-in"].firstMatch.exists)
        field.tap()
        field.typeText(address)
        let clone = app.buttons["Clone and open"].firstMatch
        XCTAssertTrue(clone.isEnabled)
        capture(step)
        clone.tap()
        let closed = field.waitForNonExistence(timeout: 12)
        let ready = readme.wait(for: \.isHittable, toEqual: true, timeout: 40)
        if !closed || !ready { capture("Checkout unavailable") }
        XCTAssertTrue(closed && ready)
    }

    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
