import XCTest

@MainActor
final class CalloutStyleFlowTests: XCTestCase {
    func testStyleChangePreservesOtherQuotesAndUndoesAsOneEdit() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.waitForExistence(timeout: 10))
        compose.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 10))
        editor.typeText("Trip\n\n> [!NOTE] Route\n\n> [!TIP] Pack **light**")
        let original = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(original.contains("[!TIP]"))
        app.buttons["note.more"].firstMatch.tap()
        app.tapEditorMenuItem("Callout style")
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = "Callout styles"
        shot.lifetime = .keepAlways
        add(shot)
        app.tapEditorMenuItem("Warning")
        let changed = original.replacingOccurrences(of: "[!TIP]", with: "[!WARNING]")
        let value = NSPredicate(format: "value == %@", changed)
        let match = XCTNSPredicateExpectation(predicate: value, object: editor)
        wait(for: [match], timeout: 5)
        editor.typeKey("z", modifierFlags: .command)
        XCTAssertEqual(editor.value as? String, original)
    }
}
