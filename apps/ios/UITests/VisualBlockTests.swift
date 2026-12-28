import XCTest

@MainActor
final class VisualBlockTests: XCTestCase {
    let app = XCUIApplication()

    func testVisualBlocksRevealOnlyTheSelectedSource() throws {
        let editor = start()
        let code = "~~~swift\nlet seats = 12\n~~~"
        let grid = "| Room | Seats |\n| :--- | ---: |\n| Garden | 12 |\n| Deck | 8 |"
        editor.typeText("Workshop spaces\n\n" + code + "\n\n" + grid + "\n\nSee you there")
        dismissKeyboard()
        let original = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(original.contains(grid))
        XCTAssertTrue(original.contains(code))
        let source = app.buttons["note.block.code.0"].firstMatch
        let table = app.buttons["note.block.table.0"].firstMatch
        capture("Visual code and table")
        XCTAssertTrue(source.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCTAssertTrue(table.isHittable)
        XCTAssertLessThanOrEqual(source.frame.maxY, table.frame.minY)
        source.tap()
        XCTAssertTrue(source.waitForNonExistence(timeout: 4))
        XCTAssertTrue(table.exists)
        capture("Editing code")
        dismissKeyboard()
        XCTAssertTrue(source.waitForExistence(timeout: 5))
        table.tap()
        XCTAssertTrue(table.waitForNonExistence(timeout: 4))
        XCTAssertTrue(source.exists)
        capture("Editing table")
        dismissKeyboard()
        XCTAssertTrue(table.waitForExistence(timeout: 5))
        XCTAssertEqual(editor.value as? String, original)
        capture("Restored visual blocks")
    }

    func testWideTableCommandsAndUndoPreserveTheRestOfTheNote() throws {
        let editor = start()
        let grid = "A | B | C | D | E\n---|---|---|---|---\n1 | 2 | 3 | 4 | 5"
        editor.typeText("Inventory\n\n" + grid + "\n\nSummary")
        dismissKeyboard()
        let original = try XCTUnwrap(editor.value as? String)
        let table = app.buttons["note.block.table.0"].firstMatch
        XCTAssertTrue(table.wait(for: \.isHittable, toEqual: true, timeout: 6))
        capture("Wide grid")
        table.tap()
        let more = app.buttons["More formatting"].firstMatch
        XCTAssertTrue(more.wait(for: \.isHittable, toEqual: true, timeout: 5))
        more.tap()
        let insert = app.buttons["Insert 1 row below"].firstMatch
        XCTAssertTrue(insert.waitForExistence(timeout: 4))
        capture("Formatting inside table")
        insert.tap()
        let changed = try XCTUnwrap(editor.value as? String)
        XCTAssertNotEqual(changed, original)
        XCTAssertTrue(changed.contains("1 | 2 | 3 | 4 | 5\n\nSummary"))
        let undo = app.buttons["note.undo"].firstMatch
        XCTAssertTrue(undo.wait(for: \.isHittable, toEqual: true, timeout: 5))
        capture("Inserted row")
        undo.tap()
        expectText(original, in: editor)
        editor.typeKey("z", modifierFlags: [.shift, .command])
        expectText(changed, in: editor)
        editor.typeKey("z", modifierFlags: .command)
        expectText(original, in: editor)
        capture("Undone row insertion")
        dismissKeyboard()
        XCTAssertTrue(table.waitForExistence(timeout: 5))
    }

    func testDiagramOpensAsFencedText() throws {
        let editor = start()
        editor.typeText("Journey\n\n~~~mermaid\nflowchart LR\n  Start --> Finish\n~~~\n\nEnd")
        dismissKeyboard()
        let original = editor.value as? String
        let diagram = app.buttons["note.block.mermaid.0"].firstMatch
        XCTAssertTrue(diagram.wait(for: \.isHittable, toEqual: true, timeout: 20))
        capture("Diagram in editor")
        diagram.tap()
        XCTAssertTrue(diagram.waitForNonExistence(timeout: 5))
        capture("Editing diagram")
        dismissKeyboard()
        XCTAssertEqual(editor.value as? String, original)
        XCTAssertTrue(diagram.waitForExistence(timeout: 6))
    }

    func testNewWhiteboardShowsAPreviewAndKeepsTheOriginalIdentifier() throws {
        let editor = start()
        let board = "~~~tldraw id=planning\n{}\n~~~"
        editor.typeText("Plans\n\n" + board + "\n\nAfter")
        dismissKeyboard()
        let original = try XCTUnwrap(editor.value as? String)
        let preview = app.buttons["note.block.whiteboard.0"].firstMatch
        XCTAssertTrue(preview.wait(for: \.isHittable, toEqual: true, timeout: 8))
        capture("Whiteboard")
        preview.tap()
        XCTAssertTrue(preview.waitForNonExistence(timeout: 5))
        capture("Editing board")
        dismissKeyboard()
        XCTAssertEqual(editor.value as? String, original)
        XCTAssertTrue(preview.waitForExistence(timeout: 6))
    }

    func testCaretStaysVisibleAtAnUnborderedTablesLastCell() throws {
        let editor = start()
        let grid = "😀 | B\n---|---\n1 | 2"
        editor.typeText("Inventory\n\n" + grid)
        let preview = app.buttons["note.block.table.0"].firstMatch
        XCTAssertFalse(preview.exists)
        let original = try XCTUnwrap(editor.value as? String)
        app.buttons["More formatting"].firstMatch.tap()
        let insert = app.buttons["Insert 1 column right"].firstMatch
        XCTAssertTrue(insert.waitForExistence(timeout: 5))
        insert.tap()
        editor.typeText("3")
        XCTAssertTrue((editor.value as? String)?.contains("1 | 2|") == true)
        XCTAssertTrue((editor.value as? String)?.contains("3") == true)
        XCTAssertFalse(preview.exists)
        XCTAssertNotEqual(original, editor.value as? String)
        dismissKeyboard()
        XCTAssertTrue(preview.waitForExistence(timeout: 5))
        capture("Added last column")
        preview.tap()
        XCTAssertTrue(preview.waitForNonExistence(timeout: 5))
        editor.typeText("X")
        XCTAssertTrue((editor.value as? String)?.contains("😀X") == true)
    }

    func testFindOutsideTheBlockDoesNotHideTheEditingCaret() throws {
        let editor = start()
        editor.typeText("Guide\n\n~~~swift\nlet seats = 12\n~~~\n\nEnd")
        dismissKeyboard()
        let preview = app.buttons["note.block.code.0"].firstMatch
        XCTAssertTrue(preview.waitForExistence(timeout: 6))
        app.typeKey("f", modifierFlags: .command)
        let query = app.textFields["note.find.query"].firstMatch
        XCTAssertTrue(query.waitForExistence(timeout: 6))
        query.typeText("Guide")
        preview.tap()
        XCTAssertTrue(preview.waitForNonExistence(timeout: 5))
        capture("Coding while Find is open")
        editor.typeText("// ")
        XCTAssertTrue((editor.value as? String)?.contains("// let seats") == true)
    }

    private func expectText(_ text: String, in editor: XCUIElement) {
        let match = NSPredicate(format: "value == %@", text)
        let updated = XCTNSPredicateExpectation(predicate: match, object: editor)
        XCTAssertEqual(XCTWaiter.wait(for: [updated], timeout: 5), .completed, editor.value as? String ?? "")
    }

    private func start() -> XCUIElement {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.wait(for: \.isHittable, toEqual: true, timeout: 20))
        compose.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        return editor
    }

    private func dismissKeyboard() {
        let done = app.buttons["note.done"].firstMatch
        XCTAssertTrue(done.wait(for: \.isHittable, toEqual: true, timeout: 6))
        done.tap()
        XCTAssertTrue(done.waitForNonExistence(timeout: 5))
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
