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
        app.buttons["note.more"].firstMatch.tap()
        let remove = app.buttons["Delete Note"].firstMatch
        XCTAssertTrue(remove.waitForExistence(timeout: 4))
        capture("Menu actions")
        remove.tap()
        XCTAssertTrue(remove.waitForExistence(timeout: 4))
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

    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
