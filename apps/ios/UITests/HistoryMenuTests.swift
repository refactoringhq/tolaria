import XCTest

@MainActor
final class HistoryMenuTests: XCTestCase {
    let app = XCUIApplication()
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var more: XCUIElement { app.buttons["note.more"].firstMatch }

    func testCompactHistoryTracksTypingUndoAndRedo() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US",
                               "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityL"]
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.wait(for: \.isHittable, toEqual: true, timeout: 20))
        compose.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        try XCTSkipUnless(editor.frame.width < 600, "Requires a compact editor column")
        let original = try XCTUnwrap(editor.value as? String)
        editor.typeText("Workshop")
        let typed = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(typed.contains("Workshop"))
        perform("undo", caption: "Undo after typing")
        XCTAssertEqual(editor.value as? String, original)
        perform("redo", caption: "Redo after Undo")
        XCTAssertEqual(editor.value as? String, typed)
        capture("Restored heading")
        let done = app.buttons["note.done"].firstMatch
        XCTAssertTrue(done.isHittable)
        done.tap()
        XCTAssertTrue(done.waitForNonExistence(timeout: 5))
    }

    private func perform(_ action: String, caption: String) {
        XCTAssertTrue(more.wait(for: \.isHittable, toEqual: true, timeout: 4))
        more.tap()
        let button = app.buttons["note." + action].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 4))
        capture(caption)
        XCTAssertTrue(button.isEnabled)
        button.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
