import XCTest

@MainActor
final class InspectorCompletionFlowTests: XCTestCase {
    let app = XCUIApplication()
    private var field: XCUIElement { app.descendants(matching: .any)["inspector.value"].firstMatch }
    private var save: XCUIElement { app.buttons["inspector.save"].firstMatch }

    func testCompletingAQuotedTagKeepsTheOtherTagAfterRelaunch() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        let title = "Garden " + UUID().uuidString.prefix(6)
        let input = app.textViews["note-text"].firstMatch
        XCTAssertTrue(input.waitForExistence(timeout: 7))
        input.typeText(title)
        tap("note.properties")
        tap("inspector.add")
        let key = app.textFields["inspector.key"].firstMatch
        XCTAssertTrue(key.waitForExistence(timeout: 5))
        key.tap()
        key.typeText("tags")
        field.tap()
        field.typeText(#"Keep, "spr"#)
        capture("Incomplete entry")
        XCTAssertFalse(save.isEnabled)
        tap("spreadsheet")
        capture("Selected suggestion")
        let expected = "Keep, spreadsheet"
        XCTAssertEqual(field.value as? String, expected)
        tap("inspector.save")
        tap("inspector.close")
        tap("note.more")
        tap("File")
        tap("Save Note")
        app.terminate()
        app.launch()
        let row = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 15))
        row.tap()
        tap("note.properties")
        tap("inspector.edit.tags")
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        XCTAssertEqual(field.value as? String, expected)
        capture("Reopened tags")
    }

    private func tap(_ key: String) {
        let matches = app.buttons.matching(NSPredicate(format: "identifier == %@ OR label == %@", key, key))
        XCTAssertTrue(matches.firstMatch.waitForExistence(timeout: 10), key)
        guard let visible = matches.allElementsBoundByIndex.first(where: { $0.isHittable }) else {
            return XCTFail("No visible button for \(key)")
        }
        visible.tap()
    }

    private func capture(_ name: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }
}
