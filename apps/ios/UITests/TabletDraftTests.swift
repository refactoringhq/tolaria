import XCTest

@MainActor
final class TabletDraftTests: XCTestCase {
    private let app = XCUIApplication()

    func testSelectedRowFollowsTypingBeforeTheFirstSave() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad)
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        // Hold the normal autosave timer so only the draft can supply the preview.
        app.launchEnvironment["TOLARIA_REHEARSE_UPDATE"] = "1"
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.waitForExistence(timeout: 18))
        compose.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        XCTAssertTrue(app.buttons["Bold"].firstMatch.wait(for: \.isHittable, toEqual: true, timeout: 7))
        let file = NSPredicate(format: "identifier BEGINSWITH %@", "note.untitled-note-")
        let row = app.buttons.matching(file).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 6))
        let identity = row.identifier
        let emptyFrame = row.frame
        capture("Blank draft")
        XCTAssertTrue(row.isSelected)
        XCTAssertTrue(row.label.contains("New Note"), row.label)
        XCTAssertFalse(row.label.contains("Untitled Note"), row.label)

        editor.typeText("Trip ideas")
        let selected = app.buttons[identity].firstMatch
        capture("Heading only")
        XCTAssertTrue(selected.label.contains("Trip ideas"), selected.label)
        XCTAssertEqual(selected.label.components(separatedBy: "Trip ideas").count, 2)
        editor.typeText("\nTake the coastal train")
        capture("Draft and preview")
        XCTAssertTrue(selected.isSelected)
        XCTAssertEqual(selected.frame.height, emptyFrame.height, accuracy: 1)
        XCTAssertEqual(selected.frame.minY, emptyFrame.minY, accuracy: 1)
        XCTAssertTrue(selected.label.contains("Trip ideas"), selected.label)
        XCTAssertTrue(selected.label.contains("Take the coastal train"), selected.label)
        XCTAssertTrue((editor.value as? String)?.contains("Trip ideas\nTake the coastal train") == true)
        XCTAssertTrue(app.buttons["Bold"].firstMatch.isHittable)
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
