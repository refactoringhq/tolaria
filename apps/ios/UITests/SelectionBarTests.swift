import XCTest

@MainActor
final class SelectionBarTests: XCTestCase {
    let app = XCUIApplication()

    private let actions = ["Organize selected notes", "Archive selected notes", "Permanently delete selected notes"]

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(app.buttons["library.compose"].firstMatch.waitForExistence(timeout: 20))
    }

    func testEmptySelectionDisablesActionsWithoutLeavingTheList() {
        app.buttons["library.more"].firstMatch.tap()
        let edit = app.buttons["library.edit"].firstMatch
        XCTAssertTrue(edit.waitForExistence(timeout: 5))
        edit.tap()
        XCTAssertTrue(app.staticTexts["0 selected"].firstMatch.waitForExistence(timeout: 5))
        capture("Empty selection")
        for label in actions {
            let action = app.buttons[label].firstMatch
            XCTAssertTrue(action.exists, label)
            XCTAssertFalse(action.isEnabled, label)
        }
        app.buttons["Done"].firstMatch.tap()
        XCTAssertTrue(app.buttons["library.search"].firstMatch.waitForExistence(timeout: 5))
    }

    func testSelectionKeepsTheActionBarInPlaceAndReturnsToTheSameNote() {
        let compose = app.buttons["library.compose"].firstMatch
        let notes = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'note.'"))
        let note = notes.firstMatch
        XCTAssertTrue(note.waitForExistence(timeout: 5))
        let original = note.identifier
        let baseline = compose.frame
        capture("Inbox before selection")

        note.press(forDuration: 1.1)
        let archive = app.buttons["Archive selected notes"].firstMatch
        XCTAssertTrue(archive.waitForExistence(timeout: 5))
        XCTAssertTrue(archive.isEnabled)
        XCTAssertFalse(compose.exists)
        capture("Actions for one selected note")
        for label in actions {
            let action = app.buttons[label].firstMatch
            XCTAssertTrue(action.isHittable, label)
            XCTAssertGreaterThanOrEqual(action.frame.height, 44, label)
            XCTAssertEqual(action.frame.midY, baseline.midY, accuracy: 1, label)
        }
        app.buttons["Done"].firstMatch.tap()
        XCTAssertTrue(compose.waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons[original].firstMatch.isHittable)
        XCTAssertEqual(compose.frame, baseline)
        capture("Inbox after selection")
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
