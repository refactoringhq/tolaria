import XCTest

@MainActor
final class LiveSuggestionTests: XCTestCase {
    let app = XCUIApplication()

    func testNewTitleAppearsInAnOpenWikilinkPickerWithoutReopening() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.waitForExistence(timeout: 20))
        compose.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        let title = "Quill" + UUID().uuidString.prefix(6).lowercased()
        editor.typeText(title + "\n[[" + title)
        let suggestion = app.buttons["note.suggestion.[[." + title].firstMatch
        let updated = suggestion.waitForExistence(timeout: 8)
        capture("Wikilink after autosave")
        XCTAssertTrue(updated)
        suggestion.tap()
        let linked = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(linked.contains("# " + title))
        XCTAssertTrue(linked.contains("[["))
        XCTAssertTrue(linked.contains("]]"))
        XCTAssertFalse(linked.contains("[[" + title + "[["))
        capture("Wikilink inserted")
    }

    private func capture(_ name: String) {
        let photo = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        photo.name = name
        photo.lifetime = .keepAlways
        add(photo)
    }
}
