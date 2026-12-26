import XCTest

@MainActor
final class InlineToolbarTests: XCTestCase {
    let app = XCUIApplication()

    func testLeavingBoldContinuesInPlainText() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.waitForExistence(timeout: 12))
        compose.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        editor.typeText("Shopping\n")
        try toggleBold()
        editor.typeText("Tea")
        try toggleBold()
        editor.typeText(" please")
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = "Plain text follows bold"
        attachment.lifetime = .keepAlways
        add(attachment)
        let text = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(text.contains("**Tea** please"), text)
        XCTAssertEqual(text.filter { $0 == "*" }.count, 4)
    }

    private func toggleBold() throws {
        let buttons = app.buttons.matching(identifier: "Bold")
        if let quick = buttons.allElementsBoundByIndex.first(where: { $0.isHittable }) {
            quick.tap()
            return
        }
        let menu = app.buttons["Formatting"].firstMatch
        XCTAssertTrue(menu.waitForExistence(timeout: 4))
        menu.tap()
        XCTAssertTrue(buttons.firstMatch.waitForExistence(timeout: 4))
        try XCTUnwrap(buttons.allElementsBoundByIndex.first(where: { $0.isHittable })).tap()
    }
}
