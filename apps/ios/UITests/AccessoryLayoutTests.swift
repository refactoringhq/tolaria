import XCTest

@MainActor
final class AccessoryLayoutTests: XCTestCase {
    private let app = XCUIApplication()

    func testMainToolsFitAndKeyboardDismissalPreservesTheChecklist() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.waitForExistence(timeout: 20))
        compose.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        editor.typeText("Trip checklist\n")
        let controls = ["Bold", "Italic", "Link", "Headings", "Lists", "Insert", "More formatting", "Hide keyboard"]
        let buttons = controls.map { app.buttons[$0].firstMatch }
        capture("Keyboard actions")
        for (name, button) in zip(controls, buttons) {
            XCTAssertTrue(button.waitForExistence(timeout: 4), name)
            XCTAssertTrue(button.isHittable, name)
            XCTAssertGreaterThanOrEqual(button.frame.width, 43.99)
            XCTAssertGreaterThanOrEqual(button.frame.height, 43.99)
        }
        let frames = buttons.map(\.frame).sorted { $0.minX < $1.minX }
        for (left, right) in zip(frames, frames.dropFirst()) {
            XCTAssertLessThanOrEqual(left.maxX, right.minX + 0.1)
            XCTAssertEqual(left.midY, right.midY, accuracy: 1)
        }
        app.buttons["Lists"].firstMatch.tap()
        let checklist = app.buttons["Checklist"].firstMatch
        XCTAssertTrue(checklist.waitForExistence(timeout: 5))
        capture("List commands")
        checklist.tap()
        editor.typeText("Pack the map")
        let source = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(source.contains("- [ ] Pack the map"))
        capture("Checklist active")
        XCTAssertTrue(app.buttons["Lists"].firstMatch.isSelected)
        XCTAssertFalse(app.buttons["Insert"].firstMatch.isSelected)
        app.buttons["Hide keyboard"].firstMatch.tap()
        XCTAssertTrue(app.buttons["note.done"].firstMatch.waitForNonExistence(timeout: 5))
        XCTAssertEqual(editor.value as? String, source)
        capture("Checklist after keyboard dismissal")
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
