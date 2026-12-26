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
        try typeWithinLink(editor, original: original)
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

    func testFirstTapEditsTheTouchedHeadingBeforeTheBody() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        editor.typeText("Explore the editor\nBody text")
        let original = try snapshot(editor, name: "Original heading")
        tap("note.done")
        let done = app.buttons["note.done"].firstMatch
        XCTAssertTrue(done.waitForNonExistence(timeout: 4))
        let heading = editor.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 116, dy: 34))
        heading.tap()
        XCTAssertTrue(done.waitForExistence(timeout: 4))
        editor.typeText("7")
        capture("Typing inside heading")
        let updated = try snapshot(editor, name: "Heading text")
        let headingText = try XCTUnwrap(updated.split(separator: "\n").first)
        XCTAssertTrue(headingText.contains("7"))
        XCTAssertTrue(updated.contains("\nBody text"))
        XCTAssertEqual(updated.replacingOccurrences(of: "7", with: ""), original)
    }

    private func snapshot(_ editor: XCUIElement, name: String) throws -> String {
        let value = try XCTUnwrap(editor.value as? String)
        let text = XCTAttachment(string: value)
        text.name = name
        text.lifetime = .keepAlways
        add(text)
        return value
    }

    private func typeWithinLink(_ editor: XCUIElement, original: String) throws {
        editor.typeText("7")
        let updated = try snapshot(editor, name: "Link text")
        capture("Typing inside the link")
        XCTAssertNotNil(updated.range(of: #"\[[^\]]*7[^\]]*\]\(tolaria-editor\.md\)"#, options: .regularExpression))
        editor.typeText(XCUIKeyboardKey.delete.rawValue)
        XCTAssertEqual(editor.value as? String, original)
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
