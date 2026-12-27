import XCTest

/// Use the isolated Check.md fixture with an empty first table cell and a display equation, x+2.
@MainActor
final class EditorSheetKeyboardTests: XCTestCase {
    private let app = XCUIApplication()
    private var divider: XCUIElement { app.descendants(matching: .any)["tablet.divider"].firstMatch }
    private var compose: XCUIElement { app.buttons["library.compose"].firstMatch }

    override func setUpWithError() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_EDITOR_SHEET_FIXTURE"] == "1")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("note.Check.md")
        XCTAssertTrue(app.textViews["note-text"].firstMatch.waitForExistence(timeout: 8))
    }

    func testTableKeepsWorkspaceInPlaceAndDiscardsDraft() {
        checkSheet("Editing a table cell", text: "Lamp") {
            tap("note.more")
            tap("note.table.edit")
            return app.descendants(matching: .any)["note.table.1.0"].firstMatch
        }
        XCTAssertFalse((app.textViews["note-text"].firstMatch.value as? String)?.contains("Lamp") ?? true)
    }

    func testEquationKeepsWorkspaceInPlaceAndDiscardsDraft() {
        tap("note.more")
        tap("note.reader.toggle")
        let formula = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "x+2")).firstMatch
        XCTAssertTrue(formula.wait(for: \.isHittable, toEqual: true, timeout: 8))
        checkSheet("Editing an equation", text: "7") {
            formula.tap()
            return app.descendants(matching: .any)["note.reader.math.text"].firstMatch
        }
        XCTAssertTrue(formula.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCTAssertEqual(formula.label.trimmingCharacters(in: .whitespacesAndNewlines), "x+2")
    }

    private func checkSheet(_ name: String, text: String, open: () -> XCUIElement) {
        let pad = UIDevice.current.userInterfaceIdiom == .pad
        let height = pad ? divider.frame.height : 0
        let position = pad ? compose.frame.midY : 0
        let field = open()
        XCTAssertTrue(field.wait(for: \.isHittable, toEqual: true, timeout: 7))
        field.tap()
        field.typeText(text)
        XCTAssertTrue((field.value as? String)?.contains(text) == true)
        capture(name)
        if pad {
            let keys = app.keyboards.firstMatch
            XCTAssertTrue(keys.exists || app.buttons["Keyboard"].firstMatch.exists)
            print("Workspace height", height, divider.frame.height, "compose", position, compose.frame.midY)
            XCTAssertGreaterThan(height, app.frame.height * 0.8)
            XCTAssertEqual(height, divider.frame.height, accuracy: 3)
            XCTAssertEqual(position, compose.frame.midY, accuracy: 3)
        }
        tap("Cancel")
        XCTAssertTrue(field.waitForNonExistence(timeout: 6))
        if pad {
            XCTAssertTrue(compose.wait(for: \.isHittable, toEqual: true, timeout: 7))
            XCTAssertEqual(height, divider.frame.height, accuracy: 3)
        }
        capture("After cancelling " + name.lowercased())
    }

    private func tap(_ id: String) {
        let button = app.buttons[id].firstMatch
        XCTAssertTrue(button.wait(for: \.isHittable, toEqual: true, timeout: 15), id)
        button.tap()
    }

    private func capture(_ name: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }
}
