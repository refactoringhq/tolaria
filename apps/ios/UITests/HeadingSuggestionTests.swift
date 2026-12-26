import XCTest

@MainActor
final class HeadingSuggestionTests: XCTestCase {
    let app = XCUIApplication()

    func testSlashChangesTheInitialTitleAndSavesOneHeadingMarker() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        editor.typeText("/h2")
        let suggestions = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'note.suggestion./.'"))
        let found = suggestions.firstMatch.waitForExistence(timeout: 4)
        capture("Heading query at the title")
        XCTAssertTrue(found)
        editor.typeText("\n")
        let title = "Beacon " + String(UUID().uuidString.prefix(6))
        editor.typeText(title)
        tap("note.done")
        let body = try XCTUnwrap(editor.value as? String)
        XCTAssertEqual(body.trimmingCharacters(in: .newlines), "## " + title)
        capture("Converted heading")
        tap("note.more")
        tap("File")
        tap("Save Note")
        app.terminate()
        app.launch()
        let row = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 15))
        row.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        XCTAssertEqual(editor.value as? String, body)
        capture("Reopened heading")
    }

    private func tap(_ id: String) {
        let buttons = app.buttons.matching(NSPredicate(format: "identifier == %@ OR label == %@", id, id))
        XCTAssertTrue(buttons.firstMatch.waitForExistence(timeout: 15), id)
        guard let control = buttons.allElementsBoundByIndex.first(where: { $0.isHittable }) else {
            return XCTFail("No visible button for \(id)")
        }
        control.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
