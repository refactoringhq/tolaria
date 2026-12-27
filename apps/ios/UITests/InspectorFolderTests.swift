import XCTest

@MainActor
final class InspectorFolderTests: XCTestCase {
    let app = XCUIApplication()

    func testMovingTheInspectedNoteSurvivesRelaunch() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let current = app.buttons["note.Filing check.md"].firstMatch
        try XCTSkipUnless(current.waitForExistence(timeout: 12), "Requires the disposable Filing check fixture")
        current.tap()
        let text = app.textViews["note-text"].firstMatch
        XCTAssertTrue(text.waitForExistence(timeout: 6))
        let original = try XCTUnwrap(text.value as? String)
        XCTAssertTrue(original.contains("Keep the body unchanged."))
        tap("note.properties")
        tap("inspector.folder")
        capture("Move the open note")
        tap("Filed")
        XCTAssertTrue(app.buttons["Cancel"].firstMatch.waitForNonExistence(timeout: 8))
        let folder = app.buttons["inspector.folder"].firstMatch
        if folder.exists && folder.isHittable {
            XCTAssertEqual(folder.value as? String, "Filed")
            tap("inspector.close")
        }
        XCTAssertTrue(text.waitForExistence(timeout: 6))
        XCTAssertEqual(text.value as? String, original)
        capture("After moving")
        app.terminate()
        app.launch()
        tap("note.Filed/Filing check.md")
        XCTAssertTrue(text.waitForExistence(timeout: 6))
        XCTAssertEqual(text.value as? String, original)
        tap("note.properties")
        XCTAssertTrue(folder.waitForExistence(timeout: 6))
        XCTAssertEqual(folder.value as? String, "Filed")
        capture("New location after restarting")
    }

    private func tap(_ id: String) {
        let control = app.buttons[id].firstMatch
        XCTAssertTrue(control.waitForExistence(timeout: 7), id)
        control.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
