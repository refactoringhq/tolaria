import XCTest

@MainActor
final class TabletWindowTests: XCTestCase {
    let app = XCUIApplication()
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var done: XCUIElement { app.buttons["note.done"].firstMatch }
    private var compose: XCUIElement { app.buttons["library.compose"].firstMatch }
    private var undo: XCUIElement { app.buttons["note.undo"].firstMatch }

    func testCaretSurvivesSplitViewAndFullScreen() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad)
        if #available(iOS 26, *) { throw XCTSkip("Requires the iPadOS Split View menu") }
        continueAfterFailure = false
        startDraft()
        app.pairWithCalendar()
        defer { app.restoreFullWindow() }
        typeBesideCalendar()
        app.restoreFullWindow()
        verifyHistory()
    }

    private func startDraft() {
        XCUIDevice.shared.orientation = .portrait
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(compose.wait(for: \.isHittable, toEqual: true, timeout: 18))
        app.restoreFullWindow()
        compose.tap()
        XCTAssertTrue(done.wait(for: \.isHittable, toEqual: true, timeout: 8))
        editor.typeText("Trip ideas\nSea port")
        for _ in 0..<4 { app.typeKey(.leftArrow, modifierFlags: []) }
        XCTAssertTrue(undo.isEnabled)
        capture("Full editor")
    }

    private func typeBesideCalendar() {
        XCTAssertTrue(done.wait(for: \.isHittable, toEqual: true, timeout: 6))
        capture("Compact editor")
        XCTAssertFalse(compose.exists)
        XCTAssertTrue(undo.isEnabled)
        // Split View transfers the keyboard between scenes. Use the actual keys
        // once they belong to Tolaria, without tapping the text to move the caret.
        for letter in ["a", "i", "r"] {
            let key = app.keyboards.firstMatch.keys[letter].firstMatch
            XCTAssertTrue(key.wait(for: \.isHittable, toEqual: true, timeout: 5))
            key.tap()
        }
        capture("Typing in Split View")
        XCTAssertTrue((editor.value as? String)?.contains("Sea airport") == true, "\(editor.value ?? "")")
    }

    private func verifyHistory() {
        capture("Expanded editor")
        XCTAssertTrue(done.isHittable)
        XCTAssertTrue(undo.isEnabled)
        undo.tap()
        XCTAssertTrue((editor.value as? String)?.contains("Sea port") == true)
        capture("Undo after expanding")
        app.buttons["note.redo"].firstMatch.tap()
        XCTAssertTrue((editor.value as? String)?.contains("Sea airport") == true)
        editor.typeText(" and sea")
        XCTAssertTrue((editor.value as? String)?.contains("Sea air and seaport") == true, "\(editor.value ?? "")")
        capture("Typing full screen")
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}

@MainActor
extension XCUIApplication {
    // The full iPad layout can show either sidebar control, or just the editor.
    private var tabletPaneControl: XCUIElement {
        let controls = ["tablet.toggleSidebar", "tablet.hideSidebar", "tablet.toggleList"]
        return buttons.matching(NSPredicate(format: "identifier IN %@", controls)).firstMatch
    }

    func pairWithCalendar() {
        chooseWindowMode("Split View")
        let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let calendar = home.icons["Create Tolaria split view with Calendar"].firstMatch
        XCTAssertTrue(calendar.wait(for: \.isHittable, toEqual: true, timeout: 6))
        calendar.tap()
        XCTAssertTrue(tabletPaneControl.waitForNonExistence(timeout: 7))
    }

    func restoreFullWindow() {
        guard !tabletPaneControl.exists else { return }
        chooseWindowMode("Full Screen")
        XCTAssertTrue(tabletPaneControl.waitForExistence(timeout: 8))
    }

    private func chooseWindowMode(_ title: String) {
        coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0))
            .withOffset(CGVector(dx: 0, dy: 12)).tap()
        let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let button = home.buttons[title].firstMatch
        XCTAssertTrue(button.wait(for: \.isHittable, toEqual: true, timeout: 4))
        button.tap()
    }
}
