import XCTest

@MainActor
final class TabletDraftTests: XCTestCase {
    private let app = XCUIApplication()

    func testReplacingAnUntouchedDraftKeepsTheEditorVisible() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad)
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_DELAY_DRAFT_REPLACEMENT"] = "1"
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        let editor = app.textViews["note-text"].firstMatch
        let bold = app.buttons["Bold"].firstMatch
        XCTAssertTrue(compose.waitForExistence(timeout: 18))
        compose.tap()
        XCTAssertTrue(bold.waitForExistence(timeout: 8))
        let draft = NSPredicate(format: "identifier BEGINSWITH %@ AND selected == true", "note.untitled-note-")
        let selected = app.buttons.matching(draft).firstMatch
        XCTAssertTrue(selected.waitForExistence(timeout: 6))
        let original = app.buttons[selected.identifier].firstMatch
        app.buttons["note.done"].firstMatch.tap()
        XCTAssertTrue(bold.waitForNonExistence(timeout: 6))
        let other = NSPredicate(format: "identifier MATCHES[c] %@ AND selected == false", #"note\..+\.(md|markdown)"#)
        let neighbor = app.buttons.matching(other).firstMatch
        XCTAssertTrue(neighbor.exists)
        let row = app.buttons[neighbor.identifier].firstMatch
        let restingY = row.frame.minY
        compose.tap()
        XCTAssertTrue(original.waitForNonExistence(timeout: 6))
        capture("Replacing draft")
        XCTAssertEqual(row.frame.minY, restingY, accuracy: 1)
        XCTAssertTrue(editor.exists)
        XCTAssertFalse(app.staticTexts["No note selected"].firstMatch.exists)
        XCTAssertFalse(bold.exists)
        XCTAssertTrue(bold.wait(for: \.isHittable, toEqual: true, timeout: 8))
        XCTAssertTrue(selected.waitForExistence(timeout: 6))
        XCTAssertEqual(row.frame.minY, restingY, accuracy: 1)
        editor.typeText("New trail")
        XCTAssertTrue((editor.value as? String)?.contains("New trail") == true)
        capture("Replacement title")
    }

    func testReplacingAnUntouchedDraftKeepsSidebarCounts() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad)
        continueAfterFailure = false
        let device = XCUIDevice.shared
        let previous = device.orientation
        defer { device.orientation = previous }
        device.orientation = .landscapeLeft
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_DELAY_DRAFT_REPLACEMENT"] = "1"
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        let bold = app.buttons["Bold"].firstMatch
        XCTAssertTrue(compose.waitForExistence(timeout: 18))
        compose.tap()
        XCTAssertTrue(bold.waitForExistence(timeout: 8))
        app.buttons["note.done"].firstMatch.tap()
        XCTAssertTrue(bold.waitForNonExistence(timeout: 6))
        let buttons = ["Inbox", "All Notes", "Note"].map { app.buttons["sidebar." + $0].firstMatch }
        if !buttons[0].isHittable { app.buttons["tablet.toggleSidebar"].firstMatch.tap() }
        XCTAssertTrue(buttons[0].wait(for: \.isHittable, toEqual: true, timeout: 5))
        let counts = buttons.map(\.label)
        let draft = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'note.untitled-note-'"))
        let original = app.buttons[draft.firstMatch.identifier].firstMatch
        compose.tap()
        XCTAssertTrue(original.waitForNonExistence(timeout: 6))
        capture("Sidebar during replacement")
        XCTAssertEqual(buttons.map(\.label), counts)
        XCTAssertFalse(bold.exists)
        XCTAssertTrue(bold.waitForExistence(timeout: 8))
        // The landscape keyboard can cover the Types section. Compare at the original height.
        app.buttons["note.done"].firstMatch.tap()
        XCTAssertTrue(bold.waitForNonExistence(timeout: 6))
        XCTAssertEqual(buttons.map(\.label), counts)
        capture("Sidebar after replacement")
    }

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
