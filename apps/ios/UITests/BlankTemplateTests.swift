import XCTest

@MainActor
final class BlankTemplateTests: XCTestCase {
    private let app = XCUIApplication()
    private var phone: Bool { UIDevice.current.userInterfaceIdiom == .phone }
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var filename: XCUIElement { app.buttons["editor-filename-action"].firstMatch }
    private var done: XCUIElement { app.buttons["note.done"].firstMatch }
    private var compose: XCUIElement { app.buttons["library.compose"].firstMatch }
    private var blank: XCUIElement { app.buttons["note.Blank.md"].firstMatch }
    private var guide: XCUIElement { app.buttons["note.Guide.md"].firstMatch }

    private let fixture = ProcessInfo.processInfo.environment["TOLARIA_DRAFT_FIXTURE"]
    private var heading: String { fixture == "indented" ? "\n\n  # " : "\n\n# " }

    override func setUpWithError() throws {
        try XCTSkipUnless(fixture == "1" || fixture == "indented")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        launch()
    }

    private func launch() {
        app.launch()
        XCTAssertTrue(guide.wait(for: \.isHittable, toEqual: true, timeout: 20))
        XCTAssertTrue(blank.waitForExistence(timeout: 6))
    }

    private func create() -> String {
        XCTAssertTrue(compose.wait(for: \.isHittable, toEqual: true, timeout: 8))
        compose.tap()
        XCTAssertTrue(done.wait(for: \.isHittable, toEqual: true, timeout: 8))
        let path = filename.label
        XCTAssertTrue(path.hasPrefix("untitled-note-"), path)
        XCTAssertEqual(editor.value as? String, heading + "\n\n\n\n")
        return path
    }

    private func leave() {
        if phone {
            app.navigationBars.buttons.firstMatch.tap()
            XCTAssertTrue(guide.wait(for: \.isHittable, toEqual: true, timeout: 7))
        } else {
            guide.tap()
            XCTAssertTrue(filename.wait(for: \.label, toEqual: "Guide.md", timeout: 7))
        }
    }

    func testLeavingAnUntouchedTemplateOnlyRemovesTheNewFile() {
        blank.tap()
        XCTAssertTrue(filename.wait(for: \.label, toEqual: "Blank.md", timeout: 8))
        leave()
        XCTAssertTrue(blank.exists)
        let path = create()
        capture("Untouched heading")
        leave()
        let row = app.buttons["note." + path].firstMatch
        let removed = row.waitForNonExistence(timeout: 4)
        capture("After leaving")
        app.terminate()
        launch()
        capture("Reopened list")
        XCTAssertFalse(row.exists, "The empty template should not survive a restart")
        XCTAssertTrue(removed, "Returning to the list should discard the pristine draft")
        XCTAssertTrue(blank.exists)
    }

    func testResumingTheTemplateStartsInItsHeadingAndPersistsTyping() {
        _ = create()
        done.tap()
        XCTAssertTrue(done.waitForNonExistence(timeout: 6))
        editor.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6)).tap()
        XCTAssertTrue(done.waitForExistence(timeout: 6))
        editor.typeText("Rock pools\nAnemones")
        let current = editor.value as? String
        capture("Resumed typing")
        XCTAssertEqual(current, heading + "Rock pools\nAnemones\n\n\n\n")
        XCTAssertTrue(filename.wait(for: \.label, toEqual: "rock-pools.md", timeout: 10))
        leave()
        app.terminate()
        launch()
        let saved = app.buttons["note.rock-pools.md"].firstMatch
        XCTAssertTrue(saved.wait(for: \.isHittable, toEqual: true, timeout: 7))
        saved.tap()
        XCTAssertTrue(filename.wait(for: \.label, toEqual: "rock-pools.md", timeout: 6))
        XCTAssertEqual(editor.value as? String, current)
        capture("Reopened title")
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
