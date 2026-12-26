import XCTest

@MainActor
final class CombinedToolbarTests: XCTestCase {
    let app = XCUIApplication()

    func testBoldAndItalicComposeAndSurviveReopening() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        try tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        let title = "Field " + UUID().uuidString.prefix(6)
        editor.typeText(title + "\n")
        try format("Bold")
        try format("Italic")
        editor.typeText("Morning")
        capture("Combined toolbar")
        try tap("note.done")
        let original = try XCTUnwrap(editor.value as? String)
        capture("Styled emphasis")
        let copy = XCTAttachment(string: original)
        copy.name = "Emphasis source"
        copy.lifetime = .keepAlways
        add(copy)
        XCTAssertTrue(original.contains("***Morning***"), original)
        try tap("note.more")
        try tap("File")
        try tap("Save Note")
        app.terminate()
        app.launch()
        let row = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 15))
        row.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        capture("Reopened emphasis")
        XCTAssertEqual(editor.value as? String, original)
    }

    private func format(_ label: String) throws {
        let options = app.buttons.matching(identifier: label)
        if let quick = options.allElementsBoundByIndex.first(where: { $0.isHittable }) {
            quick.tap()
            return
        }
        try tap("Formatting")
        try tap(label)
    }

    private func tap(_ key: String) throws {
        let predicate = NSPredicate(format: "label == %@ OR identifier == %@", key, key)
        let buttons = app.buttons.matching(predicate)
        XCTAssertTrue(buttons.firstMatch.waitForExistence(timeout: 12), key)
        let button = try XCTUnwrap(buttons.allElementsBoundByIndex.first(where: { $0.isHittable }), key)
        button.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
