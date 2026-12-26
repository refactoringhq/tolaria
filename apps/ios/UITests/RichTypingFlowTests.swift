import XCTest

@MainActor
final class RichTypingFlowTests: XCTestCase {
    let app = XCUIApplication()

    func testReturnContinuesATaskAndExitsTheEmptyRow() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.waitForExistence(timeout: 12))
        compose.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        let title = "Trip \(UUID().uuidString.prefix(6))"
        editor.typeText(title + "\n- [x] Pack\nCall\n\nReady")
        let visible = editor.value as? String
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = "Return in task list"
        shot.lifetime = .keepAlways
        add(shot)
        XCTAssertTrue(visible?.contains("- [x] Pack\n- [ ] Call\nReady") == true, visible ?? "")
        app.buttons["note.done"].firstMatch.tap()
        if UIDevice.current.userInterfaceIdiom == .phone { app.navigationBars.buttons.firstMatch.tap() }
        let row = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        app.terminate()
        app.launch()
        XCTAssertTrue(row.waitForExistence(timeout: 12))
        row.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        XCTAssertEqual(editor.value as? String, visible)
    }
}
