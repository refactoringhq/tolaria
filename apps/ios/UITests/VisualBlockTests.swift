import XCTest

extension VisualBlockTests {
    func testTableFormattingAndLabelsSurviveReadingAndCellEditing() throws {
        let editor = start()
        let grid = """
        | **Place** | *Status* |
        | :--- | ---: |
        | [Museum](https://example.invalid/map) | ~~Closed~~ |
        | [[Places/Garden\\|Garden]] | ==Open== |
        | `A\\|B` | Today<br>only |
        """
        editor.typeText("Weekend plans\n\n" + grid + "\n\nEnd")
        dismissKeyboard()
        let original = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(original.contains(grid))
        let preview = app.buttons["note.block.table.0"].firstMatch
        XCTAssertTrue(preview.wait(for: \.isHittable, toEqual: true, timeout: 7))
        let spoken = preview.label
        capture("Formatted table in the editor")
        toggleReader()
        let museum = readingCell(1, 0)
        capture("Formatted table in reading mode")
        XCTAssertEqual(museum.label, "Place, Museum")
        XCTAssertEqual(readingCell(1, 1).label, "Status, Closed")
        XCTAssertEqual(readingCell(2, 0).label, "Place, Garden")
        XCTAssertEqual(readingCell(2, 1).label, "Status, Open")
        XCTAssertEqual(readingCell(3, 0).label, "Place, A|B")
        XCTAssertTrue(spoken.contains("Museum") && spoken.contains("Garden") && spoken.contains("A|B"))
        for marker in ["**", "---", "example.invalid", "Places/", "~~", "==", "<br>"] {
            XCTAssertFalse(spoken.contains(marker), marker)
        }
        museum.tap()
        let field = app.descendants(matching: .any)["note.table.1.0"].firstMatch
        XCTAssertTrue(field.wait(for: \.isHittable, toEqual: true, timeout: 7))
        XCTAssertEqual(field.value as? String, "[Museum](https://example.invalid/map)")
        capture("Original Markdown in the table sheet")
        app.buttons["Cancel"].firstMatch.tap()
        XCTAssertTrue(museum.waitForExistence(timeout: 5))
        toggleReader()
        XCTAssertTrue(preview.waitForExistence(timeout: 6))
        expectText(original, in: editor)
    }
}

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

    func testTapNearEndOfCodeEditsTheDisplayedLine() throws {
        let editor = start()
        let comment = "// " + String(repeating: "Wide 🐝 ", count: 15)
        let snippet = "~~~swift\n\(comment)\n\nlet cost = 42\n~~~"
        editor.typeText("Trip code\n\n" + snippet + "\n\nBudget")
        dismissKeyboard()
        let original = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(original.contains(snippet))
        let preview = app.buttons["note.block.code.0"].firstMatch
        XCTAssertTrue(preview.wait(for: \.isHittable, toEqual: true, timeout: 6))
        capture("Wrapped code and empty line")
        let end = preview.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 1))
        end.withOffset(CGVector(dx: 0, dy: -20)).tap()
        XCTAssertTrue(preview.waitForNonExistence(timeout: 4))
        editor.typeText("7")
        capture("Editing last line of code")
        expectText(original.replacingOccurrences(of: "42", with: "427"), in: editor)
        dismissKeyboard()
        XCTAssertTrue(preview.waitForExistence(timeout: 5))
        capture("Updated code")
    }

    func testTableSummaryInTheNoteListAfterRelaunch() {
        let editor = start()
        let table = "| Name<br>and role | Cost |\n| --- | ---: |\n| Kim | 42 |"
        editor.typeText("Trip expenses\n\n" + table + "\n\nBudget")
        dismissKeyboard()
        if UIDevice.current.userInterfaceIdiom == .phone {
            app.navigationBars.buttons.firstMatch.tap()
        }
        let row = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Trip expenses")).firstMatch
        XCTAssertTrue(row.wait(for: \.isHittable, toEqual: true, timeout: 8))
        capture("Table in list")
        let visible = row.label
        app.terminate()
        app.launch()
        XCTAssertTrue(row.wait(for: \.isHittable, toEqual: true, timeout: 15))
        capture("Table after relaunch")
        for label in [visible, row.label] {
            XCTAssertTrue(label.contains("Name and role · Cost"), label)
            XCTAssertFalse(label.contains("<br"), label)
        }
    }

    func testTapUnderWrappedHeaderEditsOnlyThatCell() throws {
        let editor = start()
        let grid = "| Name<br>and role<br>today | Cost |\n| --- | ---: |\n| 🎟️ Day \\| night | 42 |\n| Week | 80 |"
        editor.typeText("Conference\n\n" + grid + "\n\nBudget")
        dismissKeyboard()
        let original = try XCTUnwrap(editor.value as? String)
        let table = app.buttons["note.block.table.0"].firstMatch
        XCTAssertTrue(table.wait(for: \.isHittable, toEqual: true, timeout: 6))
        capture("Wrapped header")
        table.coordinate(withNormalizedOffset: CGVector(dx: 0.75, dy: 0.70)).tap()
        XCTAssertTrue(table.waitForNonExistence(timeout: 4))
        editor.typeText("7")
        capture("Edited cost")
        let expected = original.replacingOccurrences(of: "42", with: "427")
        expectText(expected, in: editor)
        dismissKeyboard()
        XCTAssertTrue(table.waitForExistence(timeout: 5))
        capture("Updated cost")
    }

    func testTapAfterHorizontalScrollReachesLastColumn() throws {
        let editor = start()
        let columns = "A|B|C|D|E|F|G|H|I|J"
        let divider = Array(repeating: "---", count: 10).joined(separator: "|")
        editor.typeText("Progress\n\n" + columns + "\n" + divider + "\n1|2|3|4|5|6|7|8|9|10\n\nEnd")
        dismissKeyboard()
        let original = try XCTUnwrap(editor.value as? String)
        let table = app.buttons["note.block.table.0"].firstMatch
        XCTAssertTrue(table.wait(for: \.isHittable, toEqual: true, timeout: 6))
        let origin = app.coordinate(withNormalizedOffset: .zero)
        let left = origin.withOffset(CGVector(dx: table.frame.minX + 20, dy: table.frame.minY + 22))
        let right = left.withOffset(CGVector(dx: editor.frame.maxX - left.screenPoint.x - 46, dy: 0))
        capture("First columns")
        for _ in 0..<4 where table.frame.maxX > editor.frame.maxX {
            right.press(forDuration: 0.05, thenDragTo: left, withVelocity: .fast, thenHoldForDuration: 0.15)
        }
        let end = NSPredicate { _, _ in table.frame.maxX <= editor.frame.maxX }
        let visible = XCTNSPredicateExpectation(predicate: end, object: table)
        XCTAssertEqual(XCTWaiter.wait(for: [visible], timeout: 5), .completed)
        capture("Last columns")
        let bottom = table.coordinate(withNormalizedOffset: CGVector(dx: 1, dy: 1))
        bottom.withOffset(CGVector(dx: -38, dy: -17)).tap()
        XCTAssertTrue(table.waitForNonExistence(timeout: 4))
        editor.typeText("0")
        capture("Edited last cell")
        expectText(original.replacingOccurrences(of: "|10", with: "|100"), in: editor)
        dismissKeyboard()
        XCTAssertTrue(table.waitForExistence(timeout: 5))
        capture("After horizontal edit")
        XCTAssertLessThanOrEqual(table.frame.maxX, editor.frame.maxX)
    }

    func testWideTableCommandsAndUndoPreserveTheRestOfTheNote() throws {
        let editor = start()
        let grid = "A | B | C | D | E\n---|---|---|---|---\n1 | 2 | 3 | 4 | 5"
        // Mix external typing, touch editing and keyboard shortcuts in one session.
        editor.typeText("Inventor")
        editor.typeKey("y", modifierFlags: [])
        editor.typeText("\n\n" + grid + "\n\nSummary")
        dismissKeyboard()
        let original = try XCTUnwrap(editor.value as? String)
        let table = app.buttons["note.block.table.0"].firstMatch
        XCTAssertTrue(table.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCTAssertTrue(original.contains("Inventory"))
        capture("Wide grid")
        table.coordinate(withNormalizedOffset: CGVector(dx: 0.08, dy: 0.25)).tap()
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
        let redo = app.buttons["note.redo"].firstMatch
        XCTAssertTrue(redo.wait(for: \.isEnabled, toEqual: true, timeout: 5))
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
        preview.coordinate(withNormalizedOffset: CGVector(dx: 0.15, dy: 0.25)).tap()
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
}

extension VisualBlockTests {
    func testCodeColumnAndBlankLineInSecondIdenticalBlock() throws {
        let field = start()
        let block = "~~~swift\n// 🌿\n\nlet cost = 42\n~~~"
        field.typeText("Trip copies\n\n" + block + "\n\n" + block + "\n\nBudget")
        dismissKeyboard()
        let original = try XCTUnwrap(field.value as? String)
        let first = app.buttons["note.block.code.0"].firstMatch
        let second = app.buttons["note.block.code.1"].firstMatch
        XCTAssertTrue(second.wait(for: \.isHittable, toEqual: true, timeout: 6))
        capture("Identical code blocks")
        let lowerLeft = second.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 1))
        lowerLeft.withOffset(CGVector(dx: 48, dy: -20)).tap()
        XCTAssertTrue(second.waitForNonExistence(timeout: 4))
        XCTAssertTrue(first.exists)
        field.typeText("net_")
        let edited = block.replacingOccurrences(of: "cost", with: "net_cost")
        let expected = original.replacingOccurrences(of: block + "\n\nBudget", with: edited + "\n\nBudget")
        expectText(expected, in: field)
        dismissKeyboard()
        XCTAssertTrue(second.wait(for: \.isHittable, toEqual: true, timeout: 6))
        second.coordinate(withNormalizedOffset: CGVector(dx: 0.6, dy: 1))
            .withOffset(CGVector(dx: 0, dy: -39)).tap()
        XCTAssertTrue(second.waitForNonExistence(timeout: 4))
        field.typeText("// fee")
        expectText(expected.replacingOccurrences(of: "\n\nlet net_", with: "\n// fee\nlet net_"), in: field)
        dismissKeyboard()
        XCTAssertTrue(second.waitForExistence(timeout: 5))
        capture("Only the second block changed")
    }
}

private extension VisualBlockTests {
    func toggleReader() {
        for id in ["note.more", "note.reader.toggle"] {
            let button = app.buttons[id].firstMatch
            XCTAssertTrue(button.wait(for: \.isHittable, toEqual: true, timeout: 6), id)
            button.tap()
        }
    }

    func readingCell(_ row: Int, _ column: Int) -> XCUIElement {
        let match = NSPredicate(format: "identifier BEGINSWITH %@ AND identifier ENDSWITH %@",
                                "note.reader.cell.", ".\(row).\(column)")
        let cell = app.buttons.matching(match).firstMatch
        XCTAssertTrue(cell.waitForExistence(timeout: 6))
        return cell
    }

    func expectText(_ text: String, in editor: XCUIElement) {
        let match = NSPredicate(format: "value == %@", text)
        let updated = XCTNSPredicateExpectation(predicate: match, object: editor)
        XCTAssertEqual(XCTWaiter.wait(for: [updated], timeout: 5), .completed, editor.value as? String ?? "")
    }

    func start() -> XCUIElement {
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

    func dismissKeyboard() {
        let done = app.buttons["note.done"].firstMatch
        XCTAssertTrue(done.wait(for: \.isHittable, toEqual: true, timeout: 6))
        done.tap()
        XCTAssertTrue(done.waitForNonExistence(timeout: 5))
    }

    func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
