import XCTest

@MainActor
final class ThingsInteractionTests: XCTestCase {
    let app = XCUIApplication()

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_WELCOME_TOUR"] = "0"
    }

    func testWelcomeTourProgressesThroughAllFourSteps() {
        app.launchEnvironment["TOLARIA_WELCOME_TOUR"] = "1"
        app.launch()
        let explore = app.buttons["welcome.explore"].firstMatch
        XCTAssertTrue(explore.waitForExistence(timeout: 15))
        capture("Welcome")
        explore.tap()
        let action = app.buttons["welcome.action"].firstMatch
        XCTAssertTrue(app.staticTexts["Capture a thought"].waitForExistence(timeout: 5))
        XCTAssertTrue(action.wait(for: \.isEnabled, toEqual: true, timeout: 5))
        capture("Compose spotlight")
        action.tap()
        XCTAssertTrue(app.staticTexts["See how notes connect"].waitForExistence(timeout: 5))
        XCTAssertTrue(action.wait(for: \.isEnabled, toEqual: true, timeout: 5))
        capture("Properties spotlight")
        action.tap()
        XCTAssertTrue(app.staticTexts["Pick up where you left off"].waitForExistence(timeout: 5))
        XCTAssertTrue(action.wait(for: \.isEnabled, toEqual: true, timeout: 5))
        capture("Quick Find spotlight")
        app.buttons["welcome.back"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["See how notes connect"].waitForExistence(timeout: 5))
        XCTAssertTrue(action.wait(for: \.isEnabled, toEqual: true, timeout: 5))
        action.tap()
        let find = app.buttons["welcome.trySearch"].firstMatch
        XCTAssertTrue(find.wait(for: \.isEnabled, toEqual: true, timeout: 5))
        find.tap()
        XCTAssertTrue(app.searchFields["Search notes"].firstMatch.waitForExistence(timeout: 5))
    }

    func testReplayAndSkipFromSettingsHelp() {
        app.launch()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 20))
        app.showVaultSidebar()
        app.buttons["sidebar.settings"].firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Settings"].firstMatch.waitForExistence(timeout: 5))
        let help = app.buttons["settings.help"].firstMatch
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.66))
        let end = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.34))
        for _ in 0..<6 where !help.exists || !help.isHittable {
            start.press(forDuration: 0.05, thenDragTo: end, withVelocity: 650, thenHoldForDuration: 0.1)
        }
        help.tap()
        let replay = app.buttons["settings.welcomeTour"].firstMatch
        XCTAssertTrue(replay.waitForExistence(timeout: 4))
        replay.tap()
        let skip = app.buttons["welcome.skip"].firstMatch
        XCTAssertTrue(skip.wait(for: \.isHittable, toEqual: true, timeout: 6))
        skip.tap()
        XCTAssertTrue(skip.waitForNonExistence(timeout: 4))
    }

    func testWelcomeOffersPrivateAccountHandoffBeforeOpeningTheBrowser() {
        app.launchEnvironment["TOLARIA_WELCOME_TOUR"] = "1"
        app.launch()
        let signIn = app.buttons["welcome.account"].firstMatch
        XCTAssertTrue(signIn.wait(for: \.isHittable, toEqual: true, timeout: 15))
        signIn.tap()
        let local = app.buttons["account.local"].firstMatch
        XCTAssertTrue(local.waitForExistence(timeout: 8))
        capture("Account choices without contacting a server")
        local.tap()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 8))
    }

    func testGetStartedOpensRealVaultChoicesWithoutCreatingAnything() {
        app.launchEnvironment["TOLARIA_WELCOME_TOUR"] = "1"
        app.launch()
        let button = app.buttons["welcome.start"].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 15))
        button.tap()
        let create = app.buttons["welcome.create"].firstMatch
        XCTAssertTrue(create.waitForExistence(timeout: 6))
        capture("Vault setup")
        create.tap()
        XCTAssertTrue(app.textFields.firstMatch.waitForExistence(timeout: 5))
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }

    func testFloatingQuickFindAndDarkCreatePopover() {
        app.launch()
        let search = app.buttons["library.search"].firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 15))
        search.tap()

        let field = app.searchFields["Search notes"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        let cancel = app.buttons["Cancel"].firstMatch
        XCTAssertTrue(cancel.waitForExistence(timeout: 4))
        XCTAssertEqual(field.frame.midY, cancel.frame.midY, accuracy: 4)
        cancel.tap()
        XCTAssertTrue(field.waitForNonExistence(timeout: 5))

        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.wait(for: \.isHittable, toEqual: true, timeout: 6))
        compose.press(forDuration: 0.6)
        let noteOption = app.buttons["createMenu.note"].firstMatch
        XCTAssertTrue(noteOption.waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["createMenu.fromType"].firstMatch.exists)
        XCTAssertTrue(app.buttons["createMenu.view"].firstMatch.exists)
        XCTAssertTrue(app.buttons["createMenu.folder"].firstMatch.exists)
        noteOption.tap()
        XCTAssertTrue(app.textViews["note-text"].firstMatch.waitForExistence(timeout: 8))
    }
}
