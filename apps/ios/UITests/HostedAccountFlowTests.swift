import XCTest

@MainActor
final class HostedAccountFlowTests: XCTestCase {
    private let app = XCUIApplication()

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_WELCOME_TOUR"] = "0"
        app.launch()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 20))
        app.showVaultSidebar()
        app.buttons["sidebar.settings"].firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Settings"].firstMatch.waitForExistence(timeout: 5))
    }

    func testAccountIsOptionalAndSharedNotesAreExplicitlyInTheBrowser() {
        let account = item("settings.account")
        let shared = item("settings.shared")
        XCTAssertTrue(account.wait(for: \.isHittable, toEqual: true, timeout: 5))
        XCTAssertTrue(shared.isHittable)
        XCTAssertLessThan(account.frame.midY, shared.frame.midY)
        XCTAssertLessThan(shared.frame.midY, item("settings.vaults").frame.midY)
        XCTAssertEqual(shared.value as? String, "Opens in your browser")
        capture("Account and Shared with me")

        account.tap()
        let local = item("account.local")
        XCTAssertTrue(local.wait(for: \.isHittable, toEqual: true, timeout: 5))
        XCTAssertEqual(item("account.signIn").value as? String, "Opens in your browser")
        XCTAssertTrue(item("account.signUp").isHittable)
        XCTAssertFalse(app.textFields.firstMatch.exists)
        XCTAssertFalse(app.secureTextFields.firstMatch.exists)
        capture("Tolaria account")
        local.tap()
        XCTAssertTrue(account.wait(for: \.isHittable, toEqual: true, timeout: 5))
    }

    private func item(_ identifier: String) -> XCUIElement {
        app.descendants(matching: .any)[identifier].firstMatch
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
