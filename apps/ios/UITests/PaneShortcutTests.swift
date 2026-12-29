import XCTest

@MainActor
final class PaneShortcutTests: XCTestCase {
    let app = XCUIApplication()
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var filenameButton: XCUIElement { app.buttons["editor-filename-action"].firstMatch }
    private var compose: XCUIElement { app.buttons["library.compose"].firstMatch }
    private var sidebar: XCUIElement { app.buttons["sidebar.Inbox"].firstMatch }

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.prepareForPaneTests()
    }

    #if DEBUG
    func testEditorShortcutWhileLoadingLetsTheSelectedNoteOpen() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .phone)
        app.launchEnvironment["TOLARIA_READ_DELAY_MS"] = "5000"
        app.launch()
        XCTAssertTrue(compose.waitForExistence(timeout: 20))
        app.typeKey(.rightArrow, modifierFlags: [])
        let rows = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'note.'"))
        let row = try XCTUnwrap(rows.allElementsBoundByIndex.first { $0.isHittable })
        let path = String(row.identifier.dropFirst("note.".count))
        row.tap()
        let cancel = app.buttons["note.read.cancel"].firstMatch
        XCTAssertTrue(cancel.waitForExistence(timeout: 3))
        capture("Loading the first note")
        app.typeKey(.rightArrow, modifierFlags: [])
        command("1")
        XCTAssertTrue(filenameButton.waitForExistence(timeout: 8))
        XCTAssertEqual(filenameButton.label, (path as NSString).lastPathComponent)
        capture("Shortcut preserved the loading selection")
    }
    #endif

    func testDiscardingEmptyNotePreservesTheListInForwardHistory() throws {
        try phone()
        let title = "Island " + UUID().uuidString.prefix(6)
        let previous = typeNamedDraft(title)
        editor.typeKey(.rightArrow, modifierFlags: [])
        command("n")
        let different = NSPredicate(format: "label != %@", previous)
        let changed = XCTNSPredicateExpectation(predicate: different, object: filenameButton)
        XCTAssertEqual(XCTWaiter.wait(for: [changed], timeout: 5), .completed)
        command("2")
        waitForList()
        palette("Go Back")
        verifyEditor(previous, title: title)
        palette("Go Forward")
        waitForList()
        capture("Forward returned to list after discarding empty note")
    }

    #if DEBUG && targetEnvironment(simulator)
    func testPaneSwitchKeepsDraftOnScreenUntilItCanSave() throws {
        app.launchEnvironment["TOLARIA_REHEARSE_UPDATE"] = "1"
        try phone()
        let title = "Harbor " + UUID().uuidString.prefix(6)
        editor.typeText(title)
        let path = filenameButton.label
        editor.typeKey(.rightArrow, modifierFlags: [])
        command("2")
        let retry = app.buttons["Retry"].firstMatch
        XCTAssertTrue(retry.wait(for: \.isHittable, toEqual: true, timeout: 5))
        XCTAssertFalse(app.alerts.firstMatch.exists)
        capture("Save failed before switching panes")
        verifyEditor(path, title: title)
        command("2")
        waitForList()
        let saved = app.buttons["note." + expectedFilename(title)].firstMatch
        XCTAssertTrue(saved.waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["note." + path].firstMatch.exists)
        app.terminate()
        app.launchEnvironment.removeValue(forKey: "TOLARIA_REHEARSE_UPDATE")
        app.launch()
        XCTAssertTrue(saved.waitForExistence(timeout: 15))
        XCTAssertTrue(saved.label.contains(title))
        capture("Saved on the next pane switch")
    }
    #endif

    func testListAndSidebarRetainAnEditedNoteAndBackStillClosesIt() throws {
        try phone()
        let title = "Cove " + UUID().uuidString.prefix(6)
        let path = typeNamedDraft(title)
        editor.typeKey(.rightArrow, modifierFlags: [])
        capture("Original note")
        command("2")
        waitForList()
        capture("Note list")
        command("1")
        verifyEditor(path, title: title)
        command("3")
        XCTAssertTrue(sidebar.waitForExistence(timeout: 7))
        capture("Library")
        command("1")
        verifyEditor(path, title: title)
        capture("Back in the same editor")
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.003, dy: 0.5))
        start.press(forDuration: 0.1, thenDragTo: start.withOffset(CGVector(dx: app.frame.width * 0.9, dy: 0)))
        waitForList()
        command("1")
        XCTAssertFalse(editor.waitForExistence(timeout: 1.5))
        XCTAssertTrue(compose.isHittable)
        app.terminate()
        app.launch()
        let saved = app.buttons["note." + path].firstMatch
        XCTAssertTrue(saved.waitForExistence(timeout: 15))
        XCTAssertTrue(saved.label.contains(title))
        capture("Saved once after relaunch")
    }

    func testPaletteReturnsToTheEditorAndFindTargetsTheVisibleList() throws {
        try phone()
        let title = "Jetty " + UUID().uuidString.prefix(6)
        let path = typeNamedDraft(title)
        editor.typeKey(.rightArrow, modifierFlags: [])
        palette("Editor + Note List")
        waitForList()
        command("f")
        let field = app.searchFields["Search notes"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        capture("Find in vault from the list")
        command(".")
        XCTAssertTrue(field.waitForNonExistence(timeout: 6))
        palette("Editor Only")
        verifyEditor(path, title: title)
        capture("Return from the command palette")
    }

    func testPristineCreationSurvivesOnlyTheSidebarShortcut() throws {
        try phone()
        let path = filenameButton.label
        editor.typeKey(.rightArrow, modifierFlags: [])
        command("3")
        XCTAssertTrue(sidebar.waitForExistence(timeout: 7))
        command("1")
        XCTAssertTrue(filenameButton.waitForExistence(timeout: 7))
        XCTAssertEqual(filenameButton.label, path)
        command("3")
        XCTAssertTrue(sidebar.waitForExistence(timeout: 7))
        command("2")
        waitForList()
        command("1")
        XCTAssertFalse(editor.waitForExistence(timeout: 1.5))
        app.terminate()
        app.launch()
        XCTAssertTrue(compose.waitForExistence(timeout: 15))
        XCTAssertFalse(app.buttons["note." + path].firstMatch.exists)
        capture("Untouched creation discarded on opening list")
    }

    func testRegularTabletChangesColumnsWithoutDismissingTheEditor() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad)
        let device = XCUIDevice.shared
        let previous = device.orientation
        defer { device.orientation = previous }
        device.orientation = .landscapeLeft
        launch()
        let title = "Cliffs " + UUID().uuidString.prefix(6)
        let path = typeNamedDraft(title)
        tap("note.done")
        app.typeKey(.rightArrow, modifierFlags: [])
        command("1")
        XCTAssertTrue(compose.wait(for: \.isHittable, toEqual: false, timeout: 5))
        verifyEditor(path, title: title)
        capture("Editor only")
        command("2")
        XCTAssertTrue(compose.wait(for: \.isHittable, toEqual: true, timeout: 5))
        verifyEditor(path, title: title)
        capture("Editor beside list")
        command("3")
        XCTAssertTrue(sidebar.wait(for: \.isHittable, toEqual: true, timeout: 5))
        verifyEditor(path, title: title)
        capture("Editor beside both columns")
    }

    private func expectedFilename(_ title: String) -> String {
        title.lowercased().replacingOccurrences(of: " ", with: "-") + ".md"
    }

    private func typeNamedDraft(_ title: String) -> String {
        editor.typeText(title)
        let path = expectedFilename(title)
        XCTAssertTrue(filenameButton.wait(for: \.label, toEqual: path, timeout: 10), filenameButton.label)
        XCTAssertTrue(filenameButton.wait(for: \.isEnabled, toEqual: true, timeout: 6))
        return path
    }

    private func phone() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .phone)
        launch()
    }

    private func launch() {
        app.launch()
        XCTAssertTrue(compose.waitForExistence(timeout: 20))
        app.typeKey(.rightArrow, modifierFlags: [])
        compose.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        XCTAssertTrue(filenameButton.waitForExistence(timeout: 6))
    }

    private func command(_ key: String) {
        app.typeKey(key, modifierFlags: .command)
    }

    private func waitForList() {
        XCTAssertTrue(compose.waitForExistence(timeout: 7))
        XCTAssertTrue(compose.wait(for: \.isHittable, toEqual: true, timeout: 5))
        XCTAssertTrue(filenameButton.waitForNonExistence(timeout: 5))
    }

    private func verifyEditor(_ path: String, title: String) {
        XCTAssertTrue(filenameButton.waitForExistence(timeout: 6))
        XCTAssertEqual(filenameButton.label, path)
        XCTAssertTrue((editor.value as? String)?.contains(title) == true)
    }

    private func palette(_ title: String) {
        command("k")
        let field = app.searchFields["Search"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        field.typeText(title)
        let match = NSPredicate(format: "label CONTAINS %@ AND selected == true", title)
        XCTAssertTrue(app.buttons.matching(match).firstMatch.waitForExistence(timeout: 5))
        capture("Palette for " + title)
        field.typeText("\n")
    }

    private func tap(_ key: String) {
        let control = app.buttons[key].firstMatch
        XCTAssertTrue(control.waitForExistence(timeout: 6))
        control.tap()
    }

    private func capture(_ label: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = label
        image.lifetime = .keepAlways
        add(image)
    }
}
