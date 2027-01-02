import XCTest

@MainActor
final class SourceInsertionFlowTests: XCTestCase {
    private let app = XCUIApplication()
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var content: XCUIElement { app.textViews["note.source.content"].firstMatch }

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        editor.typeText("Trip\n")
    }

    func testTypedCodeCancelRestoresQueryAndSaveIsOneUndoStep() throws {
        editor.typeText("/code")
        let before = try XCTUnwrap(editor.value as? String)
        tap("note.suggestion./.Code block")
        XCTAssertTrue(content.waitForExistence(timeout: 5))
        content.tap()
        content.typeText("discard")
        tap("Cancel")
        XCTAssertTrue(content.waitForNonExistence(timeout: 5))
        XCTAssertEqual(editor.value as? String, before)
        tap("note.suggestion./.Code block")
        XCTAssertTrue(content.waitForExistence(timeout: 5))
        content.tap()
        content.typeText("print(42)")
        tap("note.block.save")
        XCTAssertTrue(content.waitForNonExistence(timeout: 5))
        let result = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(result.contains("```text\nprint(42)\n```"), result)
        XCTAssertFalse(result.contains("/code"))
        editor.typeKey("z", modifierFlags: .command)
        XCTAssertEqual(editor.value as? String, before)
    }

    func testToolbarSourcePreviewsCanBeCancelledWithoutReplacingSelection() throws {
        editor.typeText("Keep")
        for _ in 0..<4 { editor.typeKey(.leftArrow, modifierFlags: .shift) }
        let before = try XCTUnwrap(editor.value as? String)
        for title in ["Math", "Mermaid", "Whiteboard"] {
            tap("note.blocks.open")
            let query = app.textFields["note.blocks.query"].firstMatch
            XCTAssertTrue(query.waitForExistence(timeout: 4))
            query.typeText(title)
            tap("note.suggestion./." + title)
            XCTAssertTrue(content.waitForExistence(timeout: 5))
            let proof = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
            proof.name = "Before inserting " + title
            proof.lifetime = .keepAlways
            add(proof)
            tap("Cancel")
            XCTAssertTrue(content.waitForNonExistence(timeout: 5))
            XCTAssertEqual(editor.value as? String, before)
        }
        editor.typeText("Restored")
        XCTAssertTrue((editor.value as? String)?.contains("Restored") == true)
        XCTAssertFalse((editor.value as? String)?.contains("Keep") == true)
    }

    func testPaletteOpensCodeBlockWithoutAnActiveKeyboard() throws {
        tap("note.done")
        let before = try XCTUnwrap(editor.value as? String)
        app.typeKey("k", modifierFlags: .command)
        let search = app.searchFields["Search"].firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 5))
        search.typeText("Code block")
        let match = NSPredicate(format: "label CONTAINS %@ AND selected == true", "Code block")
        XCTAssertTrue(app.buttons.matching(match).firstMatch.waitForExistence(timeout: 5))
        search.typeText("\n")
        XCTAssertTrue(content.waitForExistence(timeout: 5))
        tap("Cancel")
        XCTAssertTrue(content.waitForNonExistence(timeout: 5))
        XCTAssertEqual(editor.value as? String, before)
        XCTAssertFalse(app.buttons["note.done"].firstMatch.exists)
    }

    func testTypingAfterSavingCodeLeavesTheFenceIntact() throws {
        editor.typeText("/code")
        tap("note.suggestion./.Code block")
        XCTAssertTrue(content.waitForExistence(timeout: 5))
        content.tap()
        content.typeText("print(42)")
        tap("note.block.save")
        XCTAssertTrue(content.waitForNonExistence(timeout: 5))
        editor.typeText("Beach")
        let result = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(result.contains("print(42)\n```\n\nBeach"), result)
    }

    func testInsertMenuTableKeepsSelectedTextAndUndoesAsOneEdit() throws {
        editor.typeText("Keep")
        for _ in 0..<4 { editor.typeKey(.leftArrow, modifierFlags: .shift) }
        let before = try XCTUnwrap(editor.value as? String)
        if UIDevice.current.userInterfaceIdiom == .pad { tap("Text formatting") }
        tap("Insert")
        tap("Table")
        let inserted = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(inserted.contains("Keep\n\n| A | B |"), inserted)
        editor.typeKey("z", modifierFlags: .command)
        XCTAssertEqual(editor.value as? String, before)
    }

    private func tap(_ key: String) {
        let control = app.buttons[key].firstMatch
        XCTAssertTrue(control.wait(for: \.isHittable, toEqual: true, timeout: 12), key)
        control.tap()
    }
}
