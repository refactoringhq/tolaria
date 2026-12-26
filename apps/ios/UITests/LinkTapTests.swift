import XCTest

@MainActor
final class LinkTapTests: XCTestCase {
    let app = XCUIApplication()

    func testFirstTapEditsAndLongPressOpensTheSameLink() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let editor = app.textViews["note-text"].firstMatch
        tap("library.compose")
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        editor.typeText("[Explore the editor](tolaria-editor.md)")
        let original = try XCTUnwrap(editor.value as? String)
        tap("note.done")
        let done = app.buttons["note.done"].firstMatch
        XCTAssertTrue(done.waitForNonExistence(timeout: 4))
        capture("Unfocused link")

        // Touch inside the first heading, beyond the leading inset and Markdown prefix.
        let link = editor.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 116, dy: 34))
        link.tap()
        let editing = done.waitForExistence(timeout: 4)
        capture("First tap")
        XCTAssertEqual(editor.value as? String, original)
        XCTAssertTrue(editing)
        done.tap()
        XCTAssertTrue(done.waitForNonExistence(timeout: 4))

        link.press(forDuration: 1)
        let menu = app.buttons["Edit link"].firstMatch
        let editable = menu.waitForExistence(timeout: 4)
        capture("Link actions")
        XCTAssertTrue(editable)
        tap("Open")
        let guide = NSPredicate(format: "value CONTAINS %@", "# Editor")
        let shown = XCTNSPredicateExpectation(predicate: guide, object: editor)
        XCTAssertEqual(XCTWaiter.wait(for: [shown], timeout: 6), .completed)
        capture("Destination")
    }

    private func tap(_ id: String) {
        let button = app.buttons[id].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 12))
        button.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
