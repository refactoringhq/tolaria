import XCTest

@MainActor
final class DraftExportTests: XCTestCase {
    private let app = XCUIApplication()

    func testInterruptedDraftOffersAnExactCopyAndStillAllowsRetryAfterClosing() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_COMPOSE_SAVE"] == "1")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_HOLD_TYPING_SAVE"] = "1"
        app.launchEnvironment["TOLARIA_REHEARSE_UPDATE"] = "1"
        app.launchEnvironment["TOLARIA_FAIL_DRAFT_TWICE"] = "1"
        app.launch()
        tap("note.Beach.md")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        editor.tap()
        XCTAssertTrue(app.buttons["note.done"].firstMatch.waitForExistence(timeout: 5))
        editor.coordinate(withNormalizedOffset: CGVector(dx: 0.75, dy: 0.35)).tap()
        editor.typeText(" again")
        XCTAssertEqual(editor.value as? String, "Beach again")
        app.typeKey("s", modifierFlags: .command)
        tap("note.recoverCopy")
        app.tapEditorMenuItem("Export draft as Markdown")
        XCTAssertTrue(app.staticTexts["Beach again"].firstMatch.waitForExistence(timeout: 7))
        XCTAssertTrue(app.buttons["file.export"].firstMatch.exists)
        capture("Export the pending draft")
        tap("Done")
        XCTAssertTrue(app.buttons["note.recoverCopy"].firstMatch.waitForExistence(timeout: 7))
        XCTAssertTrue(app.buttons["Retry"].firstMatch.isEnabled)
        XCTAssertEqual(editor.value as? String, "Beach again")
    }

    private func tap(_ name: String) {
        let button = app.buttons[name].firstMatch
        XCTAssertTrue(button.wait(for: \.isHittable, toEqual: true, timeout: 15), name)
        button.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
