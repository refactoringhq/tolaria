import XCTest

@MainActor
final class EditorDisplayTestsUI: XCTestCase {
    let app = XCUIApplication()

    func testRichEditingAndPinnedContext() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.wait(for: \.isHittable, toEqual: true, timeout: 20))
        compose.tap()
        let input = app.textViews["note-text"].firstMatch
        XCTAssertTrue(input.waitForExistence(timeout: 8))
        let heading = "Autumn planning"
        input.typeText(heading)
        capture("Heading with cursor")
        input.typeText("\n\nA **bold** move\n\n- One\nTwo")
        capture("Lists while typing")
        let metadata = app.buttons["note.metadata"].firstMatch
        XCTAssertTrue(metadata.isHittable)
        let initialY = metadata.frame.minY
        input.typeText(String(repeating: "\nStep", count: 40))
        capture("Scrolled while typing")
        if !app.buttons["note.undo"].firstMatch.isHittable {
            app.buttons["note.more"].firstMatch.tap()
            XCTAssertTrue(app.buttons["note.undo"].firstMatch.waitForExistence(timeout: 4))
            capture("Text history when space is limited")
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.06, dy: 0.5)).tap()
        }
        let done = app.buttons["note.done"].firstMatch
        XCTAssertTrue(done.wait(for: \.isHittable, toEqual: true, timeout: 5))
        done.tap()
        input.swipeUp()
        let bar = app.navigationBars.containing(.button, identifier: "note.more").firstMatch
        capture("Scrolled editor")
        XCTAssertTrue(bar.staticTexts[heading].firstMatch.waitForExistence(timeout: 5))
        XCTAssertEqual(metadata.frame.minY, initialY, accuracy: 2)
        XCTAssertTrue((input.value as? String)?.contains("**bold**") == true)
        input.swipeDown()
        input.swipeDown()
        capture("Back to the heading")
        XCTAssertTrue(bar.staticTexts[heading].firstMatch.waitForNonExistence(timeout: 5))
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
