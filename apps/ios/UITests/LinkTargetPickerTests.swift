import XCTest

@MainActor
final class LinkTargetPickerTests: XCTestCase {
    private let app = XCUIApplication()
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var field: XCUIElement { app.textFields["note.link.target"].firstMatch }

    func testChangeTargetStagesTheExistingAliasAndHeadingBeforeSavingOrCancelling() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        editor.typeText("[[Old#Breadcrumb%20Bar%20Actions|Explore the editor]]")
        let original = try XCTUnwrap(editor.value as? String)
        tap("note.done")
        let point = editor.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 116, dy: 34))
        point.press(forDuration: 1)
        tap("Change target")
        chooseGuide()
        tap("Cancel")
        checkSource(original)

        point.press(forDuration: 1)
        tap("Change target")
        chooseGuide()
        tap("note.link.save")
        checkSource(original.replacingOccurrences(of: "[[Old#", with: "[[tolaria-editor#"))
        let undo = app.buttons["note.undo"].firstMatch
        if !undo.isHittable { tap("note.more") }
        tap("note.undo")
        checkSource(original)
    }

    private func chooseGuide() {
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        XCTAssertFalse(app.buttons["note.link.save"].firstMatch.isEnabled)
        field.tap()
        field.typeText("tolaria-editor")
        field.typeText("\n")
        let choice = app.buttons["note.link.choice.tolaria-editor.md"].firstMatch
        XCTAssertTrue(choice.waitForExistence(timeout: 6))
        if !choice.isHittable { app.swipeUp() }
        capture("Notes matching the filename")
        choice.tap()
        XCTAssertEqual(field.value as? String, "tolaria-editor#Breadcrumb%20Bar%20Actions")
        XCTAssertTrue(app.buttons["note.link.save"].firstMatch.isEnabled)
        capture("Picked note with original alias and heading")
    }

    private func checkSource(_ expected: String) {
        XCTAssertTrue(field.waitForNonExistence(timeout: 6))
        XCTAssertTrue(editor.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCTAssertEqual(editor.value as? String, expected)
    }

    private func tap(_ id: String) {
        let button = app.buttons[id].firstMatch
        XCTAssertTrue(button.wait(for: \.isHittable, toEqual: true, timeout: 10), id)
        button.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
