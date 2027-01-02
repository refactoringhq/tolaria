import XCTest

@MainActor
final class SlashLinkFlowTests: XCTestCase {
    private let app = XCUIApplication()
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }

    func testCancellingAndUndoingALinkBesideInlineCodePreserveTheCommand() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        editor.typeText("Link draft\n`keep`")
        editor.typeKey(.leftArrow, modifierFlags: .command)
        editor.typeText("/link")
        let original = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(original.contains("/link`keep`"))
        capture("Slash query before inline code")

        enterTarget()
        tap("Cancel")
        checkSource(original)
        capture("Cancel preserved the query and inline code")

        enterTarget()
        tap("note.link.save")
        checkSource(original.replacingOccurrences(of: "/link", with: "[[Target]]"))
        capture("Saved link beside unchanged inline code")

        let undo = app.buttons["note.undo"].firstMatch
        if !undo.isHittable { tap("note.more") }
        tap("note.undo")
        checkSource(original)
        capture("One undo restored the original query")
    }

    private func enterTarget() {
        tap("note.suggestion./.Link to note")
        let field = app.textFields["note.link.target"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        XCTAssertFalse(app.buttons["note.link.remove"].firstMatch.exists)
        field.tap()
        field.typeText("Target")
    }

    private func checkSource(_ expected: String) {
        XCTAssertTrue(app.textFields["note.link.target"].firstMatch.waitForNonExistence(timeout: 6))
        XCTAssertTrue(editor.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCTAssertEqual(editor.value as? String, expected)
    }

    private func tap(_ id: String) {
        let button = app.buttons[id].firstMatch
        XCTAssertTrue(button.wait(for: \.isHittable, toEqual: true, timeout: 15), id)
        button.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
