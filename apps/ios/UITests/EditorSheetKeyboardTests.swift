import XCTest

/// Use isolated Check.md with an empty first body cell and the display equation $$x+2$$.
/// TOLARIA_HEADER_FIXTURE also requires tables "A | " and "Place | Time" with the data below,
/// followed by a fenced equation, a Swift block and a JSON block.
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

    func testRepairAnEmptyHeaderWithoutLosingOtherCells() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_HEADER_FIXTURE"] == "1")
        let editor = app.textViews["note-text"].firstMatch
        let original = try XCTUnwrap(editor.value as? String)
        tap("note.more")
        tap("note.table.edit")
        let cell = app.descendants(matching: .any)["note.table.1.0"].firstMatch
        XCTAssertTrue(cell.wait(for: \.isHittable, toEqual: true, timeout: 7))
        let header = app.descendants(matching: .any)["note.table.0.0"].firstMatch
        let save = app.buttons["note.block.save"].firstMatch
        let target = app.buttons["note.block.target"].firstMatch
        XCTAssertTrue(target.isEnabled)
        cell.tap()
        cell.typeText("Lamp")
        XCTAssertTrue(save.isEnabled)
        capture("Edited inventory")
        let trailing = header.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.5))
        trailing.tap()
        XCTAssertTrue(header.wait(for: \.isHittable, toEqual: true, timeout: 4))
        trailing.tap()
        header.typeText(XCUIKeyboardKey.delete.rawValue)
        capture("Cleared last heading")
        XCTAssertTrue(save.wait(for: \.isEnabled, toEqual: false, timeout: 3))
        tryToDismissSheet()
        capture("After the swipe")
        XCTAssertTrue(cell.exists)
        XCTAssertEqual(cell.value as? String, "Lamp")
        XCTAssertFalse(target.isEnabled)
        header.tap()
        header.typeText("Item")
        XCTAssertTrue(save.isEnabled)
        capture("Restored table heading")
        tap("note.block.save")
        XCTAssertTrue(editor.waitForExistence(timeout: 5))
        let text = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(text.contains("| Item |  |\n| :--- | ---: |\n| Lamp | 2 |"))
        XCTAssertTrue(text.contains("| Place | Time |\n| --- | --- |\n| Garden | 4pm |"))
        capture("Repaired table in note")
        editor.coordinate(withNormalizedOffset: CGVector(dx: 0.21, dy: 0.05)).tap()
        tap("note.undo")
        let match = NSPredicate(format: "value == %@", original)
        let restored = XCTNSPredicateExpectation(predicate: match, object: editor)
        XCTAssertEqual(XCTWaiter.wait(for: [restored], timeout: 5), .completed)
        capture("Undo restored the original table")
    }

    func testInvalidCodeLanguageProtectsDraftUntilCancel() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_HEADER_FIXTURE"] == "1")
        let editor = app.textViews["note-text"].firstMatch
        let original = try XCTUnwrap(editor.value as? String)
        tap("note.more")
        tap("note.source.edit")
        let picker = app.buttons["note.block.target"].firstMatch
        if !app.textFields["editor.sourceBlock.language"].firstMatch.waitForExistence(timeout: 2) {
            tap("note.block.target")
            tap("2 · swift")
        }
        let language = app.textFields["editor.sourceBlock.language"].firstMatch
        XCTAssertTrue(language.waitForExistence(timeout: 4))
        language.tap()
        language.typeText(" invalid")
        XCTAssertFalse(app.buttons["note.block.save"].firstMatch.isEnabled)
        capture("Incomplete language")
        tryToDismissSheet()
        capture("Code draft after swipe")
        XCTAssertTrue(language.exists)
        XCTAssertFalse(picker.isEnabled)
        tap("Cancel")
        XCTAssertTrue(editor.waitForExistence(timeout: 5))
        XCTAssertEqual(editor.value as? String, original)
    }

    private func tryToDismissSheet() {
        let bar = app.navigationBars.containing(.button, identifier: "note.block.save").firstMatch
        let origin = bar.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.25))
        let end = origin.withOffset(CGVector(dx: 0, dy: app.frame.height * 0.58))
        origin.press(forDuration: 0.08, thenDragTo: end, withVelocity: 950, thenHoldForDuration: 0.12)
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
