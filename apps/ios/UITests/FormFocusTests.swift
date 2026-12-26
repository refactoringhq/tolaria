import XCTest

@MainActor
final class FormFocusTests: XCTestCase {
    let app = XCUIApplication()

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
    }

    func testFolderFormYieldsFocusAndRequiresExplicitCreation() throws {
        let device = XCUIDevice.shared
        let previous = device.orientation
        defer { device.orientation = previous }
        let more = app.buttons["library.more"].firstMatch
        XCTAssertTrue(more.waitForExistence(timeout: 12))
        more.tap()
        let buttons = app.buttons.matching(identifier: "Create folder")
        XCTAssertTrue(buttons.firstMatch.waitForExistence(timeout: 4))
        try XCTUnwrap(buttons.allElementsBoundByIndex.first(where: { $0.isHittable })).tap()
        let field = app.textFields["file.name"].firstMatch
        let presented = field.waitForExistence(timeout: 5)
        capture("New folder")
        XCTAssertTrue(presented)
        verifyKeyboardHidden()
        field.tap()
        field.typeText("Trip \(UUID().uuidString.prefix(6))")
        let create = app.buttons["file.confirmName"].firstMatch
        verifyAccessible(field, action: create)
        device.orientation = previous == .portrait ? .landscapeLeft : .portrait
        verifyAccessible(field, action: create)
        field.typeText("\n")
        XCTAssertTrue(field.isHittable)
        app.buttons["Cancel"].firstMatch.tap()
        XCTAssertTrue(field.waitForNonExistence(timeout: 4))
        XCTAssertTrue(more.isHittable)
    }

    func testAddingPropertyPausesEditorAndCancelsWithoutLosingText() {
        let editor = compose()
        app.buttons["note.properties"].firstMatch.tap()
        let add = app.buttons["inspector.add"].firstMatch
        XCTAssertTrue(add.waitForExistence(timeout: 5))
        verifyKeyboardHidden()
        add.tap()
        let name = app.textFields["inspector.key"].firstMatch
        XCTAssertTrue(name.waitForExistence(timeout: 5))
        verifyKeyboardHidden()
        name.tap()
        name.typeText("season")
        let cancel = app.buttons["Cancel"].firstMatch
        verifyAccessible(name, action: cancel)
        cancel.tap()
        let close = app.buttons["inspector.close"].firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 4))
        close.tap()
        XCTAssertTrue((editor.value as? String)?.contains("Field notes") == true)
    }

    private func compose() -> XCUIElement {
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.waitForExistence(timeout: 12))
        compose.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        editor.typeText("Field notes")
        return editor
    }

    private func verifyKeyboardHidden() {
        let hidden = app.keyboards.firstMatch.waitForNonExistence(timeout: 4)
        capture("Editor hands off focus")
        XCTAssertTrue(hidden)
    }

    private func verifyAccessible(_ field: XCUIElement, action: XCUIElement) {
        let keyboard = app.keyboards.firstMatch
        XCTAssertTrue(keyboard.waitForExistence(timeout: 4))
        XCTAssertTrue(field.isHittable)
        XCTAssertLessThanOrEqual(field.frame.maxY, keyboard.frame.minY + 1)
        XCTAssertTrue(action.isHittable)
        XCTAssertLessThanOrEqual(action.frame.maxY, keyboard.frame.minY + 1)
        capture("Form controls above keyboard")
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
