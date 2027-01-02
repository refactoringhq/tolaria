import XCTest

@MainActor
final class RestoredNoteTests: XCTestCase {
    let app = XCUIApplication()

    func testUndoOfTheOpenNoteRestoresTheEditorAndOneLibraryRow() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.waitForExistence(timeout: 20))
        compose.tap()
        let input = app.textViews["note-text"].firstMatch
        XCTAssertTrue(input.waitForExistence(timeout: 8))
        let title = "Recovered " + UUID().uuidString.prefix(6)
        let entry = title + "\nKeep the original details."
        input.typeText(entry)
        app.buttons["note.done"].firstMatch.tap()
        capture("Original note")
        let more = app.buttons["note.more"].firstMatch
        let origin = more.frame
        more.tap()
        let remove = app.buttons["Move to Trash"].firstMatch
        XCTAssertTrue(remove.waitForExistence(timeout: 4))
        capture("Menu actions")
        remove.tap()
        XCTAssertTrue(remove.waitForExistence(timeout: 4))
        capture("Confirm from the editor menu")
        checkDeleteAnchor(in: app, title: "Move to Trash", source: origin)
        remove.tap()
        let undo = app.buttons["workspace.undo"].firstMatch
        XCTAssertTrue(undo.waitForExistence(timeout: 5))
        undo.tap()
        let restored = input.waitForExistence(timeout: 6)
        capture("After Undo")
        XCTAssertTrue(restored)
        XCTAssertTrue((input.value as? String)?.contains("# " + entry) == true)
        app.terminate()
        app.launch()
        let rows = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", title))
        XCTAssertTrue(rows.firstMatch.waitForExistence(timeout: 18))
        XCTAssertEqual(rows.count, 1)
        rows.firstMatch.tap()
        XCTAssertTrue(input.waitForExistence(timeout: 8))
        XCTAssertTrue((input.value as? String)?.contains("# " + entry) == true)
    }

    func testCancelDeleteFromPaletteLeavesOriginalEditorAndNoUndo() throws {
        continueAfterFailure = false
        guard ProcessInfo.processInfo.environment["TOLARIA_BULK_FIXTURE"] != nil else {
            throw XCTSkip("Requires the disposable Field note")
        }
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let row = app.buttons["note.Field.md"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 20))
        app.typeKey(.rightArrow, modifierFlags: [])
        row.tap()
        let input = app.textViews["note-text"].firstMatch
        XCTAssertTrue(input.waitForExistence(timeout: 6))
        let original = try XCTUnwrap(input.value as? String)
        app.typeKey("k", modifierFlags: .command)
        let field = app.searchFields["Search"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        field.typeText("Delete Note")
        let match = NSPredicate(format: "label CONTAINS %@ AND selected == true", "Delete Note")
        XCTAssertTrue(app.buttons.matching(match).firstMatch.waitForExistence(timeout: 5))
        field.typeText("\n")
        XCTAssertTrue(field.waitForNonExistence(timeout: 5))
        let remove = app.buttons["Move to Trash"].firstMatch
        XCTAssertTrue(remove.waitForExistence(timeout: 5))
        capture("Confirm from the palette")
        if app.frame.width >= 700 {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0.7)).tap()
        } else {
            app.buttons["Cancel"].firstMatch.tap()
        }
        XCTAssertTrue(remove.waitForNonExistence(timeout: 5))
        XCTAssertEqual(input.value as? String, original)
        XCTAssertFalse(app.buttons["workspace.undo"].firstMatch.exists)
        capture("Original editor after cancellation")
    }

    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
