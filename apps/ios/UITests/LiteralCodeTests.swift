import XCTest

@MainActor
final class LiteralCodeTests: XCTestCase {
    let app = XCUIApplication()

    func testCodeKeepsTheBacktickAndReturnsToTheOriginalText() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.waitForExistence(timeout: 15))
        compose.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        try selectAll(in: editor)
        editor.typeText("one`two")
        let original = try snapshot(editor, name: "Original")
        XCTAssertEqual(original, "one`two")
        try selectAll(in: editor)
        try toggleCode()
        let formatted = try snapshot(editor, name: "Code")
        try toggleCode()
        let restored = try snapshot(editor, name: "Unwrapped")
        XCTAssertEqual(formatted, original.replacingOccurrences(of: "one`two", with: "``one`two``"))
        XCTAssertEqual(restored, original)
    }

    private func selectAll(in editor: XCUIElement) throws {
        let select = app.menuItems["Select All"].firstMatch
        editor.tap()
        if !select.waitForExistence(timeout: 1) { editor.tap() }
        XCTAssertTrue(select.waitForExistence(timeout: 3))
        select.tap()
    }

    private func toggleCode() throws {
        let options = app.buttons.matching(identifier: "Code")
        if let quick = options.allElementsBoundByIndex.first(where: { $0.isHittable }) {
            quick.tap()
            return
        }
        let menu = app.buttons["More formatting"].firstMatch
        XCTAssertTrue(menu.waitForExistence(timeout: 5))
        menu.tap()
        XCTAssertTrue(options.firstMatch.waitForExistence(timeout: 5))
        try XCTUnwrap(options.allElementsBoundByIndex.first { $0.isHittable }).tap()
    }

    private func snapshot(_ editor: XCUIElement, name: String) throws -> String {
        let text = try XCTUnwrap(editor.value as? String)
        for attachment in [XCTAttachment(string: text), XCTAttachment(screenshot: app.screenshot())] {
            attachment.name = name
            attachment.lifetime = .keepAlways
            add(attachment)
        }
        return text
    }
}
