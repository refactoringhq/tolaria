import XCTest

@MainActor
final class EditorHardwareShortcutTests: XCTestCase {
    private let app = XCUIApplication()
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var done: XCUIElement { app.buttons["note.done"].firstMatch }
    private var close: XCUIElement { app.buttons["inspector.close"].firstMatch }

    override func setUpWithError() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_HARDWARE_FIXTURE"] == "1")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
    }

    func testPropertiesTogglesWhileEditingWithoutInsertingText() {
        focus("Guide.md", text: "Sea grass")
        editor.typeText(", ink")
        let draft = "Sea grass, ink"
        XCTAssertEqual(editor.value as? String, draft)
        toggleProperties()
        let closed = close.waitForNonExistence(timeout: 5)
        capture("Properties toggled off")
        XCTAssertTrue(closed)
        XCTAssertEqual(editor.value as? String, draft)
    }

    func testSettingsShortcutPreservesOrdinaryCommas() {
        focus("Beach.md", text: "Beach")
        editor.typeText(", Italy")
        let draft = "Beach, Italy"
        XCTAssertEqual(editor.value as? String, draft)
        editor.typeKey(",", modifierFlags: .command)
        let dismiss = app.navigationBars["Settings"].buttons["Done"].firstMatch
        let opened = dismiss.wait(for: \.isHittable, toEqual: true, timeout: 5)
        capture("Settings shortcut")
        XCTAssertTrue(opened)
        dismiss.tap()
        XCTAssertTrue(dismiss.waitForNonExistence(timeout: 5))
        XCTAssertEqual(editor.value as? String, draft)
    }

    func testItalicAndUndoRemainIndependentOfProperties() {
        focus("Coast.md", text: "Coast")
        editor.typeKey("a", modifierFlags: .command)
        editor.typeKey("i", modifierFlags: .command)
        capture("Italic selection")
        XCTAssertEqual(editor.value as? String, "*Coast*")
        XCTAssertFalse(close.exists)
        app.typeKey("z", modifierFlags: .command)
        XCTAssertEqual(editor.value as? String, "Coast")
    }

    func testPropertiesTogglesAfterEditingEnds() {
        focus("Tide.md", text: "Tide pools")
        done.tap()
        XCTAssertTrue(done.waitForNonExistence(timeout: 5))
        toggleProperties()
        XCTAssertTrue(close.waitForNonExistence(timeout: 5))
        capture("Back to the note")
        XCTAssertEqual(editor.value as? String, "Tide pools")
    }

    private func focus(_ filename: String, text: String) {
        let row = app.buttons["note." + filename].firstMatch
        XCTAssertTrue(row.wait(for: \.isHittable, toEqual: true, timeout: 16))
        row.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        XCTAssertEqual(editor.value as? String, text)
        editor.tap()
        XCTAssertTrue(done.wait(for: \.isHittable, toEqual: true, timeout: 6))
        editor.coordinate(withNormalizedOffset: CGVector(dx: 0.75, dy: 0.35)).tap()
        editor.typeKey(.rightArrow, modifierFlags: [])
    }

    private func toggleProperties() {
        app.typeKey("i", modifierFlags: [.command, .shift])
        let opened = close.wait(for: \.isHittable, toEqual: true, timeout: 5)
        capture("Properties requested")
        XCTAssertTrue(opened)
        app.typeKey("i", modifierFlags: [.command, .shift])
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
