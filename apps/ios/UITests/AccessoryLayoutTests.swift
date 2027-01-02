import XCTest

@MainActor
final class AccessoryLayoutTests: XCTestCase {
    private let app = XCUIApplication()
    private var tablet: Bool { UIDevice.current.userInterfaceIdiom == .pad }

    func testResumingAnEmptyDraftStartsInTheHeading() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.wait(for: \.isHittable, toEqual: true, timeout: 20))
        compose.tap()
        let editor = app.textViews["note-text"].firstMatch
        let done = app.buttons["note.done"].firstMatch
        XCTAssertTrue(done.wait(for: \.isHittable, toEqual: true, timeout: 8))
        done.tap()
        XCTAssertTrue(done.waitForNonExistence(timeout: 5))
        XCTAssertTrue(app.buttons["Text formatting"].firstMatch.waitForNonExistence(timeout: 5))
        capture("Empty draft")
        let page = editor.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        page.tap()
        editor.typeText("Field notes\nOn the ridge")
        capture("Resumed draft")
        let source = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(source.contains("# Field notes\nOn the ridge"), source)
        let file = app.buttons["editor-filename-action"].firstMatch
        let renamed = NSPredicate(format: "label BEGINSWITH 'field-notes' AND label ENDSWITH '.md'")
        let named = XCTNSPredicateExpectation(predicate: renamed, object: file)
        XCTAssertEqual(XCTWaiter.wait(for: [named], timeout: 10), .completed, file.label)
        done.tap()
        XCTAssertTrue(done.waitForNonExistence(timeout: 5))
        page.tap()
        editor.typeText("Sunset")
        let updated = try XCTUnwrap(editor.value as? String)
        capture("Resumed body")
        XCTAssertTrue(updated.contains("# Field notes\nOn the ridge"), updated)
        XCTAssertTrue(updated.trimmingCharacters(in: .newlines).hasSuffix("Sunset"), updated)
        done.tap()
        XCTAssertTrue(done.waitForNonExistence(timeout: 5))
    }

    func testMainToolsFitAndKeyboardDismissalPreservesTheChecklist() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.wait(for: \.isHittable, toEqual: true, timeout: 20))
        compose.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        editor.typeText("Trip checklist\n")
        let controls = tablet
            ? ["Text formatting", "Bold", "Italic", "More formatting", "Checklist", "Link to note",
               "note.blocks.open", "Hide keyboard"]
            : ["note.blocks.open", "Text formatting", "Checklist", "Link to note", "Insert",
               "More formatting", "Hide keyboard"]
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
        let checklist = app.buttons["Checklist"].firstMatch
        XCTAssertTrue(checklist.waitForExistence(timeout: 5))
        capture("Checklist on the main toolbar")
        checklist.tap()
        editor.typeText("Pack the map")
        let source = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(source.contains("- [ ] Pack the map"))
        capture("Checklist active")
        XCTAssertTrue(checklist.isSelected)
        XCTAssertFalse(app.buttons["note.blocks.open"].firstMatch.isSelected)
        app.buttons["Hide keyboard"].firstMatch.tap()
        XCTAssertTrue(app.buttons["note.done"].firstMatch.waitForNonExistence(timeout: 5))
        XCTAssertEqual(editor.value as? String, source)
        capture("Checklist after keyboard dismissal")
    }

    func testHeadingInsertAndMoreMenusKeepTheOriginalSelection() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.wait(for: \.isHittable, toEqual: true, timeout: 20))
        compose.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        editor.typeText("Conference\nAgenda")
        let controls = [("Text formatting", "Heading 6"), ("Insert", "Wikilink"), ("More formatting", "Highlight")]
        for (name, option) in controls {
            if tablet && name == "Insert" { app.buttons["Text formatting"].firstMatch.tap() }
            let menu = app.buttons[name].firstMatch
            XCTAssertTrue(menu.wait(for: \.isHittable, toEqual: true, timeout: 5))
            menu.tap()
            let action = app.buttons[option].firstMatch
            XCTAssertTrue(action.waitForExistence(timeout: 5))
            capture(name + " options")
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0.12)).tap()
            XCTAssertTrue(action.waitForNonExistence(timeout: 4))
        }
        editor.typeText(" items")
        XCTAssertTrue((editor.value as? String)?.contains("Agenda items") == true)
    }

    func testChangingHeadingLevelAndReturningToBodyKeepsTheInsertionPoint() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.wait(for: \.isHittable, toEqual: true, timeout: 20))
        compose.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        editor.typeText("Trip\nGarden")
        let control = app.buttons["Text formatting"].firstMatch
        XCTAssertTrue(control.wait(for: \.isHittable, toEqual: true, timeout: 5))
        let initial = control.frame
        for (command, prefix) in [("Heading 2", "## "), ("Heading 3", "### "), ("Paragraph", "")] {
            control.tap()
            let item = app.buttons[command].firstMatch
            XCTAssertTrue(item.waitForExistence(timeout: 5))
            capture("Before choosing " + command)
            item.tap()
            XCTAssertTrue(control.wait(for: \.isSelected, toEqual: !prefix.isEmpty, timeout: 4))
            XCTAssertEqual(control.frame.midX, initial.midX, accuracy: 1)
            XCTAssertTrue(try XCTUnwrap(editor.value as? String).contains("\n" + prefix + "Garden"))
        }
        editor.typeText(" walk")
        XCTAssertTrue(try XCTUnwrap(editor.value as? String).contains("\nGarden walk"))
        capture("Back to paragraph")
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
