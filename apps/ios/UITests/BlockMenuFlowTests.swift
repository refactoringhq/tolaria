import XCTest

@MainActor
final class BlockMenuFlowTests: XCTestCase {
    private let app = XCUIApplication()
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var filter: XCUIElement { app.textFields["note.blocks.query"].firstMatch }

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        editor.typeText("Trip\n")
    }

    func testFilterFromToolbarAndCancelKeepTheOriginalSelection() throws {
        editor.typeText("North")
        let original = try XCTUnwrap(editor.value as? String)
        tap("note.blocks.open")
        XCTAssertTrue(filter.waitForExistence(timeout: 5))
        capture("Insert block at the caret")
        filter.typeText("zzzz")
        XCTAssertTrue(app.staticTexts["note.blocks.empty"].firstMatch.waitForExistence(timeout: 4))
        capture("No matching blocks")
        tap("note.blocks.close")
        XCTAssertTrue(filter.waitForNonExistence(timeout: 5))
        XCTAssertEqual(editor.value as? String, original)
        editor.typeText(" shore")
        XCTAssertTrue((editor.value as? String)?.contains("North shore") == true)
        tap("note.blocks.open")
        XCTAssertTrue(filter.waitForExistence(timeout: 5))
        filter.typeText("section")
        tap("note.suggestion./.Heading 2")
        XCTAssertTrue((editor.value as? String)?.contains("## North shore") == true)
    }

    func testTypedPickerKeyboardAndEscape() throws {
        editor.typeText("/")
        let first = app.buttons["note.suggestion./.Paragraph"].firstMatch
        let heading = app.buttons["note.suggestion./.Heading 2"].firstMatch
        let task = app.buttons["note.suggestion./.Checklist"].firstMatch
        XCTAssertTrue(first.wait(for: \.isSelected, toEqual: true, timeout: 5))
        XCTAssertGreaterThanOrEqual(heading.frame.minY, first.frame.maxY - 1)
        XCTAssertGreaterThanOrEqual(task.frame.minY, heading.frame.maxY - 1)
        XCTAssertTrue(app.buttons["Text formatting"].firstMatch.isHittable)
        capture("Typed slash with the formatting bar visible")
        editor.typeKey(.tab, modifierFlags: [])
        XCTAssertTrue(heading.wait(for: \.isSelected, toEqual: true, timeout: 3))
        editor.typeKey(.tab, modifierFlags: .shift)
        XCTAssertTrue(first.wait(for: \.isSelected, toEqual: true, timeout: 3))
        let original = try XCTUnwrap(editor.value as? String)
        editor.typeKey(.escape, modifierFlags: [])
        XCTAssertTrue(first.waitForNonExistence(timeout: 3))
        XCTAssertEqual(editor.value as? String, original)
        editor.typeText("task")
        tap("note.suggestion./.Checklist")
        editor.typeText("Pack")
        XCTAssertTrue((editor.value as? String)?.contains("- [ ] Pack") == true)
    }

    func testBackspaceClosesTypedPickerAndNormalSuggestionsStillWork() {
        editor.typeText("/")
        let first = app.buttons["note.suggestion./.Paragraph"].firstMatch
        XCTAssertTrue(first.waitForExistence(timeout: 5))
        editor.typeText(XCUIKeyboardKey.delete.rawValue)
        XCTAssertTrue(first.waitForNonExistence(timeout: 4))
        editor.typeText(":rock")
        let emoji = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'note.suggestion.:.'"))
        XCTAssertTrue(emoji.firstMatch.waitForExistence(timeout: 5))
        emoji.firstMatch.tap()
        XCTAssertTrue(app.buttons["Text formatting"].firstMatch.waitForExistence(timeout: 5))
    }

    func testUnmatchedTypedCommandLeavesReturnAndArrowKeysToEditor() {
        let empty = app.staticTexts["note.blocks.empty"].firstMatch
        editor.typeText("/zzzz")
        XCTAssertTrue(empty.waitForExistence(timeout: 4))
        editor.typeText("\n")
        XCTAssertTrue(empty.waitForNonExistence(timeout: 4))
        editor.typeText("/zzzz")
        XCTAssertTrue(empty.waitForExistence(timeout: 4))
        editor.typeKey(.upArrow, modifierFlags: [])
        editor.typeText("!")
        XCTAssertTrue((editor.value as? String)?.contains("/zzzz!\n/zzzz") == true)
    }

    func testCancellingToolbarDoesNotReopenDismissedSlash() {
        let task = app.buttons["note.suggestion./.Checklist"].firstMatch
        editor.typeText("/task")
        XCTAssertTrue(task.waitForExistence(timeout: 4))
        editor.typeKey(.escape, modifierFlags: [])
        XCTAssertTrue(task.waitForNonExistence(timeout: 4))
        tap("note.blocks.open")
        XCTAssertTrue(filter.waitForExistence(timeout: 4))
        tap("note.blocks.close")
        XCTAssertTrue(filter.waitForNonExistence(timeout: 4))
        editor.typeText("\nPack")
        XCTAssertTrue((editor.value as? String)?.contains("/task\nPack") == true)
    }

    private func tap(_ key: String) {
        let control = app.buttons[key].firstMatch
        XCTAssertTrue(control.wait(for: \.isHittable, toEqual: true, timeout: 15), key)
        control.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
