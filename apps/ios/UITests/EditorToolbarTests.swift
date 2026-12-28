import XCTest

@MainActor
final class EditorToolbarTests: XCTestCase {
    let app = XCUIApplication()

    func testReadingAndTypingShareOneRowOfIndependentActions() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let notes = NSPredicate(format: "identifier BEGINSWITH 'note.' AND identifier ENDSWITH[c] '.md'")
        let row = app.buttons.matching(notes).firstMatch
        XCTAssertTrue(row.wait(for: \.isHittable, toEqual: true, timeout: 18))
        row.tap()
        let field = app.textViews["note-text"].firstMatch
        XCTAssertTrue(field.wait(for: \.isHittable, toEqual: true, timeout: 8))
        checkActions(editing: false)
        // Tap the first line. A proportional offset can land inside an inline image.
        field.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 76, dy: 21)).tap()
        let done = button("done")
        XCTAssertTrue(done.wait(for: \.isHittable, toEqual: true, timeout: 5))
        checkActions(editing: true)
        XCTAssertLessThanOrEqual(button("more").frame.maxX, done.frame.minX)
        done.tap()
        XCTAssertTrue(done.waitForNonExistence(timeout: 5))
        button("more").tap()
        XCTAssertTrue(app.buttons["File"].firstMatch.waitForExistence(timeout: 5))
    }

    private func button(_ action: String) -> XCUIElement { app.buttons["note." + action].firstMatch }

    private func checkActions(editing: Bool) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = editing ? "Typing toolbar" : "Reading toolbar"
        shot.lifetime = .keepAlways
        add(shot)
        let actions = (editing ? ["undo", "redo"] : []) + ["properties", "more"]
        var previous: CGRect?
        for action in actions {
            let item = button(action)
            XCTAssertTrue(item.isHittable, action)
            let frame = item.frame
            // Accessibility can return 43.999999999999986 after converting to screen coordinates.
            XCTAssertGreaterThanOrEqual(frame.width + 0.001, 44, action)
            XCTAssertGreaterThanOrEqual(frame.height + 0.001, 44, action)
            if let previous {
                XCTAssertEqual(frame.midY, previous.midY, accuracy: 1, action)
                XCTAssertGreaterThanOrEqual(frame.minX + 0.001, previous.maxX, action)
                XCTAssertLessThanOrEqual(frame.minX - previous.maxX, 8.001, action)
            }
            previous = frame
        }
    }
}
