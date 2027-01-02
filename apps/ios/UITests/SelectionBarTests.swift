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

        note.selectFromPreview(in: app)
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

    func testSelectingKeepsTheSameNoteAndDisablesIndividualSwipes() {
        let notes = app.collectionViews.descendants(matching: .any)
        let button = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'note.'")).firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 5))
        let identifier = button.identifier
        let label = button.label
        button.selectFromPreview(in: app)
        let selected = app.staticTexts["1 selected"].firstMatch
        XCTAssertTrue(selected.waitForExistence(timeout: 5))
        let row = notes[identifier].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 4))
        XCTAssertEqual(row.label, label)
        let start = row.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5))
        let end = row.coordinate(withNormalizedOffset: CGVector(dx: 0.15, dy: 0.5))
        start.press(forDuration: 0.04, thenDragTo: end, withVelocity: 450, thenHoldForDuration: 0)
        capture("Trailing swipe during selection")
        XCTAssertTrue(selected.exists)
        XCTAssertFalse(app.buttons["Mark as Organized"].firstMatch.exists)
        XCTAssertFalse(app.buttons["Archive Note"].firstMatch.exists)
        row.tap()
        XCTAssertTrue(app.staticTexts["0 selected"].firstMatch.waitForExistence(timeout: 4))
        row.tap()
        XCTAssertTrue(selected.waitForExistence(timeout: 4))
        app.buttons["Done"].firstMatch.tap()
        XCTAssertTrue(app.buttons[identifier].firstMatch.waitForExistence(timeout: 4))
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
