import XCTest

@MainActor
final class TimestampSuggestionTests: XCTestCase {
    let app = XCUIApplication()
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }

    func testInsertAndUndoTimestampsWithoutChangingTheHeading() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_TIMESTAMP_FIXTURE"] == "1")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        openNote()
        editor.tap()
        XCTAssertTrue(app.buttons["note.done"].firstMatch.waitForExistence(timeout: 7))
        editor.coordinate(withNormalizedOffset: CGVector(dx: 0.6, dy: 0.4)).tap()
        editor.typeKey(.downArrow, modifierFlags: .command)
        editor.typeText("\n/today")
        let query = try body()
        XCTAssertTrue(query.hasSuffix("/today"))
        choose("Date", usingReturn: false)
        let first = try body()
        XCTAssertTrue(first.hasPrefix("# Time log"))
        XCTAssertNotNil(first.range(of: #"\d{4}-\d{2}-\d{2}$"#, options: .regularExpression))
        tap("note.undo")
        XCTAssertEqual(try body(), query)
        tap("note.redo")
        XCTAssertEqual(try body(), first)
        editor.typeText("\n/clock")
        choose("Time", usingReturn: true)
        let clock = try body()
        XCTAssertNotNil(clock.range(of: #"\n\d{2}:\d{2}$"#, options: .regularExpression))
        editor.typeText("\n/timestamp")
        choose("Date and time", usingReturn: false)
        let saved = try body()
        let pattern = #"\n\d{4}-\d{2}-\d{2} \d{2}:\d{2}$"#
        XCTAssertNotNil(saved.range(of: pattern, options: .regularExpression))
        tap("note.done")
        capture("Local timestamps")
        tap("note.more")
        tap("File")
        tap("Save Note")
        app.terminate()
        openNote()
        XCTAssertEqual(try body(), saved)
        capture("Reopened timestamps")
    }

    private func body() throws -> String { try XCTUnwrap(editor.value as? String) }

    private func openNote() {
        app.launch()
        tap("note.Time log.md")
        XCTAssertTrue(editor.waitForExistence(timeout: 10))
    }

    private func choose(_ title: String, usingReturn: Bool) {
        let item = app.buttons["note.suggestion./." + title].firstMatch
        let available = item.waitForExistence(timeout: 6)
        capture("Suggest " + title)
        XCTAssertTrue(available, title)
        if usingReturn { editor.typeText("\n") } else { item.tap() }
        XCTAssertTrue(item.waitForNonExistence(timeout: 5))
    }

    private func tap(_ id: String) {
        let query = NSPredicate(format: "identifier == %@ OR label == %@", id, id)
        let controls = app.buttons.matching(query)
        XCTAssertTrue(controls.firstMatch.waitForExistence(timeout: 18), id)
        guard let visible = controls.allElementsBoundByIndex.first(where: { $0.isHittable }) else {
            return XCTFail("No visible button for \(id)")
        }
        visible.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
