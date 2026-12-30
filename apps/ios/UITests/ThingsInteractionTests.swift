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
        let action = app.buttons["welcome.action"].firstMatch
        XCTAssertTrue(action.waitForExistence(timeout: 15))
        XCTAssertEqual(action.label, "Let’s Go!")
        action.tap()

        XCTAssertTrue(app.staticTexts["Keep your mind clear"].waitForExistence(timeout: 4))
        action.tap()

        XCTAssertTrue(app.staticTexts["Structure without lock-in"].waitForExistence(timeout: 4))
        action.tap()

        XCTAssertTrue(app.staticTexts["Your files, anywhere"].waitForExistence(timeout: 4))
        XCTAssertEqual(action.label, "Start Writing")
        action.tap()

        XCTAssertTrue(action.waitForNonExistence(timeout: 5))
        XCTAssertTrue(app.buttons["library.search"].firstMatch.waitForExistence(timeout: 8))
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
