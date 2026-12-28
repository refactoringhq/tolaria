import XCTest

@MainActor
final class EditorPaneTests: XCTestCase {
    let app = XCUIApplication()
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var compose: XCUIElement { app.buttons["library.compose"].firstMatch }
    private var filename: XCUIElement { app.buttons["editor-filename-action"].firstMatch }

    override func setUpWithError() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .phone)
        continueAfterFailure = false
        app.prepareForPaneTests()
    }

    func testReturnWhileNamingRestoresTheSameDraftAndSelection() {
        app.launchEnvironment["TOLARIA_DELAY_AUTO_NAME"] = "1"
        app.launch()
        XCTAssertTrue(compose.waitForExistence(timeout: 20))
        app.typeKey(.rightArrow, modifierFlags: [])
        compose.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        let suffix = UUID().uuidString.prefix(6).lowercased()
        let title = "Pier " + suffix
        editor.typeText(title + "\nDock!")
        editor.typeKey(.leftArrow, modifierFlags: .shift)
        app.typeKey("3", modifierFlags: .command)
        let create = app.buttons["view.create"].firstMatch
        XCTAssertTrue(create.waitForExistence(timeout: 6))
        XCTAssertTrue(create.wait(for: \.isEnabled, toEqual: false, timeout: 5))
        capture("Sidebar while naming the note")
        app.typeKey("1", modifierFlags: .command)
        XCTAssertTrue(filename.waitForExistence(timeout: 9))
        XCTAssertEqual(filename.label, "pier-" + suffix + ".md")
        XCTAssertTrue(editor.waitForExistence(timeout: 5))
        app.typeKey("x", modifierFlags: [])
        verify(title + "\nDockx")
        capture("Typing after returning to the renamed note")
        app.typeKey("z", modifierFlags: .command)
        verify(title + "\nDock!")
        capture("Undo in the same editor")
    }

    func testListRetainsCaretAndSidebarRetainsSelection() {
        create(beforePunctuation: true)
        capture("Caret before punctuation")
        switchBack(from: "2", control: compose)
        app.typeKey("x", modifierFlags: [])
        verify("Dockx!")
        app.typeKey(.leftArrow, modifierFlags: .shift)
        capture("Selected letter")
        switchBack(from: "3", control: app.buttons["sidebar.Inbox"].firstMatch)
        app.typeKey("y", modifierFlags: [])
        verify("Docky!")
        capture("Typing replaced the same selection")
    }

    func testUndoAndRedoSurviveSwitchingAwayFromTheEditor() {
        create(beforePunctuation: true)
        editor.typeKey("x", modifierFlags: [])
        verify("Dockx!")
        switchBack(from: "2", control: compose)
        app.typeKey("z", modifierFlags: .command)
        verify("Dock!")
        capture("Undo after returning from list")
        switchBack(from: "3", control: app.buttons["sidebar.Inbox"].firstMatch)
        app.typeKey("z", modifierFlags: [.shift, .command])
        verify("Dockx!")
        capture("Redo after returning from library")
    }

    func testReadingPositionSurvivesAListVisitWithoutOpeningTheKeyboard() throws {
        try openTaskFixture()
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        editor.swipeUp(velocity: .slow)
        let visible = editor.frame.insetBy(dx: 0, dy: 70)
        let buttons = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'note.task.'"))
        let marker = try XCTUnwrap(buttons.allElementsBoundByIndex.first { visible.contains($0.frame) })
        let identifier = marker.identifier
        let position = marker.frame.minY
        XCTAssertFalse(marker.label.hasSuffix("001"))
        capture("Scrolled task note")
        switchBack(from: "2", control: compose)
        let restored = app.buttons[identifier].firstMatch
        XCTAssertTrue(restored.waitForExistence(timeout: 5))
        XCTAssertEqual(restored.frame.minY, position, accuracy: 3)
        XCTAssertFalse(app.buttons["note.done"].firstMatch.exists)
        capture("Same task at the same offset")
    }

    func testPaletteSwitchKeepsTheInsertionPoint() {
        create(beforePunctuation: true)
        app.typeKey("k", modifierFlags: .command)
        let field = app.searchFields["Search"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        field.typeText("Editor + Note List\n")
        XCTAssertTrue(compose.waitForExistence(timeout: 7))
        app.typeKey("1", modifierFlags: .command)
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        app.typeKey("x", modifierFlags: [])
        verify("Dockx!")
        capture("Palette returned to the insertion point")
    }

    func testFindInNoteKeepsTheActiveMatchAfterSwitchingPanes() {
        create()
        editor.typeText(" Dock")
        editor.typeKey(.leftArrow, modifierFlags: [])
        app.typeKey("f", modifierFlags: .command)
        let query = app.textFields["note.find.query"].firstMatch
        XCTAssertTrue(query.waitForExistence(timeout: 5))
        query.typeText("Dock")
        let next = app.buttons["Next match"].firstMatch
        XCTAssertTrue(next.waitForExistence(timeout: 5))
        next.tap()
        let count = app.staticTexts["2 / 2"].firstMatch
        XCTAssertTrue(count.waitForExistence(timeout: 5))
        capture("Second match before switching")
        query.typeKey(.rightArrow, modifierFlags: [])
        switchBack(from: "2", control: compose)
        XCTAssertTrue(count.waitForExistence(timeout: 5))
        XCTAssertEqual(query.value as? String, "Dock")
        capture("Second match after switching")
    }

    func testReadModeReturnsToTheSamePassage() throws {
        try openTaskFixture()
        tap("note.more")
        let toggle = app.buttons["note.reader.toggle"].firstMatch
        XCTAssertTrue(toggle.waitForExistence(timeout: 6))
        toggle.tap()
        let buttons = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'note.reader.task.'"))
        XCTAssertTrue(buttons.firstMatch.waitForExistence(timeout: 7))
        app.swipeUp(velocity: .slow)
        let middle = app.frame.insetBy(dx: 0, dy: app.frame.height * 0.41)
        let marker = try XCTUnwrap(buttons.allElementsBoundByIndex.first { middle.contains($0.frame) })
        let identifier = marker.identifier
        let position = marker.frame.minY
        capture("Read mode before leaving")
        app.typeKey("3", modifierFlags: .command)
        XCTAssertTrue(app.buttons["sidebar.Inbox"].firstMatch.waitForExistence(timeout: 6))
        app.typeKey("1", modifierFlags: .command)
        let restored = app.buttons[identifier].firstMatch
        XCTAssertTrue(restored.waitForExistence(timeout: 6))
        XCTAssertEqual(restored.frame.minY, position, accuracy: 47)
        capture("Same passage after opening the sidebar")
    }

    func testSwitchPreservesReplaceFieldFocus() {
        create()
        tap("note.done")
        tap("note.more")
        tap("Replace in Note")
        let query = app.textFields["note.find.query"].firstMatch
        let replacement = app.textFields["note.find.replacement"].firstMatch
        XCTAssertTrue(query.waitForExistence(timeout: 5))
        query.typeText("Dock")
        XCTAssertTrue(replacement.waitForExistence(timeout: 5))
        replacement.tap()
        replacement.typeText("Pier")
        replacement.typeKey(.rightArrow, modifierFlags: [])
        capture("Replace field before switch")
        switchBack(from: "2", control: compose)
        app.typeKey("s", modifierFlags: [])
        XCTAssertEqual(query.value as? String, "Dock")
        XCTAssertEqual(replacement.value as? String, "Piers")
        capture("Typing continued in Replace")
    }

    private func openTaskFixture() throws {
        app.launch()
        XCTAssertTrue(compose.waitForExistence(timeout: 20))
        tap("library.search")
        let search = app.searchFields["Search notes"].firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 5))
        search.typeText("Pane viewpor")
        search.typeKey("t", modifierFlags: [])
        XCTAssertEqual(search.value as? String, "Pane viewport")
        let match = NSPredicate(format: "label CONTAINS 'Pane viewport.md' AND NOT (identifier BEGINSWITH 'note.')")
        let row = app.buttons.matching(match).firstMatch
        try XCTSkipUnless(row.waitForExistence(timeout: 4), "Requires the disposable long task note")
        row.tap()
    }

    private func tap(_ key: String) {
        let matches = app.buttons.matching(NSPredicate(format: "identifier == %@ OR label == %@", key, key))
        XCTAssertTrue(matches.firstMatch.waitForExistence(timeout: 6), key)
        guard let visible = matches.allElementsBoundByIndex.first(where: { $0.isHittable }) else {
            return XCTFail("No visible button for " + key)
        }
        visible.tap()
    }

    private func create(beforePunctuation: Bool = false) {
        app.launch()
        XCTAssertTrue(compose.waitForExistence(timeout: 20))
        app.typeKey(.rightArrow, modifierFlags: [])
        compose.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        editor.typeText("Dock!")
        // Position the caret in the typing session, before the save completes.
        if beforePunctuation { editor.typeKey(.leftArrow, modifierFlags: []) }
        verify("Dock!")
        // Assert a stable identity across switches after the one-time H1 rename.
        let named = NSPredicate(format: "label MATCHES 'dock(-[0-9]+)?[.]md' AND enabled == YES")
        let finished = XCTNSPredicateExpectation(predicate: named, object: filename)
        XCTAssertEqual(XCTWaiter.wait(for: [finished], timeout: 10), .completed, filename.label)
    }

    private func verify(_ title: String) {
        let match = NSPredicate(format: "value CONTAINS %@", title)
        let updated = XCTNSPredicateExpectation(predicate: match, object: editor)
        XCTAssertEqual(XCTWaiter.wait(for: [updated], timeout: 3), .completed, editor.value as? String ?? "")
    }

    private func switchBack(from key: String, control: XCUIElement) {
        let path = filename.label
        app.typeKey(key, modifierFlags: .command)
        XCTAssertTrue(control.waitForExistence(timeout: 6))
        XCTAssertTrue(filename.waitForNonExistence(timeout: 4))
        app.typeKey("1", modifierFlags: .command)
        XCTAssertTrue(filename.waitForExistence(timeout: 6))
        XCTAssertEqual(filename.label, path)
        XCTAssertTrue(editor.waitForExistence(timeout: 4))
        capture("Returned from " + key)
    }

    private func capture(_ label: String) {
        let image = XCTAttachment(screenshot: app.screenshot())
        image.name = label
        image.lifetime = .keepAlways
        add(image)
    }
}

extension XCUIApplication {
    @MainActor func prepareForPaneTests() {
        launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        // End the previous keyboard session before setting up the next one.
        if state != .notRunning {
            terminate()
            XCTAssertTrue(wait(for: .notRunning, timeout: 8))
        }
    }
}
