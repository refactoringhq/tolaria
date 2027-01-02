import XCTest

@MainActor
final class TabletPaneFlowTests: XCTestCase {
    let app = XCUIApplication()
    private var device: XCUIDevice { .shared }

    override func setUpWithError() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad)
        continueAfterFailure = false
        // Set the initial orientation without rotating the previous test's keyboard.
        if app.state != .notRunning { app.terminate() }
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    }

    func testReselectingInboxOpensItsFirstVisibleNote() throws {
        let previous = device.orientation
        defer { device.orientation = previous }
        device.orientation = .portrait
        app.launch()
        let rows = app.buttons.matching(NSPredicate(
            format: "identifier BEGINSWITH 'note.' AND identifier ENDSWITH[c] '.md'"
        ))
        XCTAssertTrue(rows.firstMatch.waitForExistence(timeout: 12))
        try XCTSkipUnless(rows.count >= 2, "Two Inbox notes are needed")
        let first = app.buttons[rows.firstMatch.identifier].firstMatch
        rows.element(boundBy: 1).tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        capture("Second Inbox note")
        if app.frame.width < 904 { tap("tablet.toggleSidebar") }
        tap("sidebar.Inbox")
        let selected = first.wait(for: \.isSelected, toEqual: true, timeout: 6)
        capture("Inbox selected again")
        XCTAssertTrue(selected)
        XCTAssertTrue(editor.isHittable)
    }

    // Use the disposable Type fixture with Atlas, Check in Inbox and an empty Archive.
    func testTypeSelectionCanBeSupersededWhileReading() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_TYPE_FIXTURE"] == "1")
        let previous = device.orientation
        defer { device.orientation = previous }
        device.orientation = .landscapeLeft
        app.launchEnvironment["TOLARIA_HOLD_READ_PATH"] = "Atlas.md"
        app.launch()
        tap("note.Check.md")
        let file = app.buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(file.wait(for: \.label, toEqual: "Check.md", timeout: 6))
        tap("sidebar.Project")
        let cancel = app.buttons["note.read.cancel"].firstMatch
        XCTAssertTrue(cancel.waitForExistence(timeout: 6))
        capture("Waiting for the first project")
        tap("sidebar.Procedure")
        XCTAssertTrue(cancel.waitForNonExistence(timeout: 6))
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        XCTAssertFalse((editor.value as? String)?.contains("Atlas") == true)
        XCTAssertTrue(app.buttons["sidebar.Procedure"].firstMatch.isSelected)
        capture("Guides superseded Projects")
        let guide = file.label
        navigate("Go Back")
        let restored = app.buttons["sidebar.Inbox"].firstMatch.wait(for: \.isSelected, toEqual: true, timeout: 6)
        capture("Back after interrupted selection")
        XCTAssertTrue(restored)
        XCTAssertTrue(file.wait(for: \.label, toEqual: "Check.md", timeout: 6))
        navigate("Go Forward")
        XCTAssertTrue(app.buttons["sidebar.Procedure"].firstMatch.wait(for: \.isSelected, toEqual: true, timeout: 6))
        XCTAssertTrue(file.wait(for: \.label, toEqual: guide, timeout: 6))
        capture("Forward to Guides")
    }

    private func navigate(_ action: String) {
        tap("note.more")
        tap("Navigation")
        tap(action)
    }

    func testChangingCollectionSavesTheDraftAndHandlesEmptyArchive() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_TYPE_FIXTURE"] == "1")
        let previous = device.orientation
        defer { device.orientation = previous }
        device.orientation = .landscapeLeft
        app.launch()
        tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        let title = "Collection " + UUID().uuidString.prefix(6)
        editor.typeText(title + "\nKeep the draft")
        tap("sidebar.Archive")
        XCTAssertTrue(editor.waitForNonExistence(timeout: 5))
        capture("Empty Archive")
        tap("sidebar.Project")
        XCTAssertTrue(app.buttons["note.Atlas.md"].firstMatch.wait(for: \.isSelected, toEqual: true, timeout: 7))
        verifyTitle("Atlas", in: editor, stage: "Project after typing")
        app.terminate()
        app.launch()
        let saved = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(saved.waitForExistence(timeout: 10))
        saved.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        verifyTitle(title + "\nKeep the draft", in: editor, stage: "Draft after relaunch")
    }

    func testChooseTheCurrentCollectionAgainToReturnToTheList() {
        let previous = device.orientation
        defer { device.orientation = previous }
        device.orientation = .portrait
        app.launch()
        if app.frame.width < 904 { tap("tablet.toggleSidebar") }
        tap("sidebar.Inbox")
        if app.frame.width < 860 { tap("tablet.toggleSidebar") }
        XCTAssertTrue(app.buttons["sidebar.Inbox"].firstMatch.isSelected)
        tap("sidebar.Inbox")
        tap("library.compose")
        XCTAssertTrue(app.textViews["note-text"].firstMatch.waitForExistence(timeout: 5))
    }

    func testAccessibilityFollowsTheVisiblePaneInPortrait() {
        let previous = device.orientation
        defer { device.orientation = previous }
        device.orientation = .portrait
        app.launch()
        let more = app.buttons["library.more"].firstMatch
        let folder = app.navigationBars.descendants(matching: .any)["vault.switcher"].firstMatch
        XCTAssertTrue(more.wait(for: \.isHittable, toEqual: true, timeout: 12))
        if app.frame.width >= 904 {
            XCTAssertTrue(folder.isHittable)
            tap("tablet.hideSidebar")
        }
        capture("Note list without sidebar controls")
        XCTAssertTrue(folder.waitForNonExistence(timeout: 2))
        XCTAssertFalse(app.buttons["sidebar.Inbox"].firstMatch.exists)
        XCTAssertFalse(app.buttons["tablet.hideSidebar"].firstMatch.exists)
        tap("tablet.toggleSidebar")
        XCTAssertTrue(folder.wait(for: \.isHittable, toEqual: true, timeout: 5))
        XCTAssertTrue(app.buttons["tablet.hideSidebar"].firstMatch.isHittable)
        XCTAssertTrue(app.buttons["tablet.toggleSidebar"].firstMatch.waitForNonExistence(timeout: 2))
        capture("Sidebar with vault menu")
        verifyListControlsBesideSidebar(more: more, folder: folder)
        tap("sidebar.Inbox")
        if app.frame.width >= 860 { tap("tablet.hideSidebar") }
        XCTAssertTrue(more.wait(for: \.isHittable, toEqual: true, timeout: 5))
        XCTAssertTrue(folder.waitForNonExistence(timeout: 2))
        XCTAssertTrue(app.buttons["tablet.toggleSidebar"].firstMatch.isHittable)
        tap("tablet.toggleList")
        capture("Editor without list controls")
        XCTAssertTrue(more.waitForNonExistence(timeout: 2))
        XCTAssertFalse(folder.exists)
        tap("tablet.toggleList")
        XCTAssertTrue(more.wait(for: \.isHittable, toEqual: true, timeout: 5))
        XCTAssertFalse(folder.exists)
    }

    private func verifyListControlsBesideSidebar(more: XCUIElement, folder: XCUIElement) {
        let compose = app.buttons["library.compose"].firstMatch
        if app.frame.width >= 818 {
            XCTAssertTrue(more.isHittable)
            XCTAssertTrue(compose.isHittable)
            XCTAssertGreaterThan(more.frame.minX, folder.frame.maxX)
            let heading = app.buttons["types.collapse"].firstMatch
            XCTAssertGreaterThanOrEqual(heading.frame.width, 78)
            for id in ["types.manage", "types.create"] {
                let button = app.buttons[id].firstMatch
                XCTAssertTrue(button.isHittable)
                XCTAssertGreaterThanOrEqual(button.frame.width, 44)
                XCTAssertGreaterThanOrEqual(button.frame.height, 44)
            }
        } else {
            XCTAssertTrue(more.waitForNonExistence(timeout: 2))
            XCTAssertFalse(compose.exists)
        }
    }

    func testHiddenListYieldsArrowKeysToTheVisibleSidebar() {
        let previous = device.orientation
        defer { device.orientation = previous }
        device.orientation = .portrait
        app.launch()
        let original = app.initialDocument()
        if app.frame.width < 904 { tap("tablet.toggleSidebar") }
        let editor = app.textViews["note-text"].firstMatch
        app.typeKey(.downArrow, modifierFlags: [])
        if app.frame.width >= 818 {
            XCTAssertTrue(editor.waitForExistence(timeout: 5))
            if ProcessInfo.processInfo.environment["TOLARIA_START_FIXTURE"] == "1" {
                XCTAssertTrue(app.buttons["note.Work/Atlas.v2.markdown"].firstMatch
                    .wait(for: \.isSelected, toEqual: true, timeout: 5))
                verifyTitle("Atlas", in: editor, stage: "Down arrow selects the second note")
            }
            XCTAssertTrue(app.buttons["sidebar.Inbox"].firstMatch.isHittable)
            XCTAssertTrue(app.buttons["library.more"].firstMatch.isHittable)
            capture("Arrow in visible list beside sidebar")
            return
        }
        app.verifyDocument(original)
        capture("Arrow in sidebar")
        // A long sidebar scrolls by one step, which can move Inbox above the viewport.
        app.typeKey(.upArrow, modifierFlags: [])
        let inbox = app.buttons["sidebar.Inbox"].firstMatch
        XCTAssertTrue(inbox.wait(for: \.isHittable, toEqual: true, timeout: 5))
        app.verifyDocument(original)
        capture("Back at Inbox")
        tap("sidebar.Inbox")
        app.typeKey(.downArrow, modifierFlags: [])
        XCTAssertTrue(editor.waitForExistence(timeout: 5))
        capture("Arrow in list")
    }

    private func verifyTitle(_ title: String, in editor: XCUIElement, stage: String) {
        capture(stage)
        XCTAssertTrue((editor.value as? String)?.contains(title) == true, stage)
    }

    private func tap(_ key: String) {
        let button = app.buttons[key].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 12))
        XCTAssertTrue(button.isHittable)
        button.tap()
    }

    private func drag(to position: CGFloat) {
        let handle = app.descendants(matching: .any)["tablet.divider"].firstMatch
        XCTAssertTrue(handle.waitForExistence(timeout: 5))
        let center = handle.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        let end = app.coordinate(withNormalizedOffset: CGVector(dx: position / app.frame.width, dy: 0.5))
        center.press(forDuration: 0.08, thenDragTo: end, withVelocity: 550, thenHoldForDuration: 0.32)
    }

    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}

// MARK: - Initial split view

extension TabletPaneFlowTests {
    private func startInbox(holdingFirstRead: Bool = false) throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_START_FIXTURE"] == "1")
        if holdingFirstRead { app.launchEnvironment["TOLARIA_HOLD_READ_PATH"] = "Work/Old draft.md" }
        app.launch()
    }

    func testColdLinkTakesPriorityOverTheFirstRow() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_START_FIXTURE"] == "1")
        app.open(try XCTUnwrap(URL(string: "tolaria://desk/Work/Atlas.v2.markdown")))
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 12))
        verifyTitle("Atlas", in: editor, stage: "Incoming link")
        XCTAssertTrue(app.buttons["note.Work/Atlas.v2.markdown"].firstMatch.isSelected)
        XCTAssertFalse(app.keyboards.firstMatch.exists)
    }

    func testEmptyVaultStillOffersCreation() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_EMPTY_INBOX"] == "1")
        app.launchEnvironment["TOLARIA_WELCOME_TOUR"] = "0"
        app.launch()
        XCTAssertTrue(app.staticTexts["New vault is ready"].firstMatch.waitForExistence(timeout: 12))
        XCTAssertTrue(app.staticTexts["Your notes will appear here."].firstMatch.waitForExistence(timeout: 6))
        XCTAssertTrue(app.buttons["inbox.templates"].firstMatch.isHittable)
        XCTAssertFalse(app.textViews["note-text"].firstMatch.exists)
        XCTAssertFalse(app.buttons["note.read.cancel"].firstMatch.exists)
        capture("Empty vault")
        tap("library.compose")
        XCTAssertTrue(app.textViews["note-text"].firstMatch.waitForExistence(timeout: 6))
        XCTAssertTrue(app.buttons["note.done"].firstMatch.waitForExistence(timeout: 6))
        capture("First draft in the empty vault")
    }

    func testOpeningInboxSelectsItsFirstRowWithoutStartingAnEdit() throws {
        try startInbox()
        let first = app.buttons["note.Work/Old draft.md"].firstMatch
        XCTAssertTrue(first.waitForExistence(timeout: 12))
        let selected = first.wait(for: \.isSelected, toEqual: true, timeout: 5)
        capture("First Inbox note")
        XCTAssertTrue(selected)
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 5))
        verifyTitle("North Star", in: editor, stage: "First note content")
        XCTAssertFalse(app.keyboards.firstMatch.exists)
        tap("note.Work/Atlas.v2.markdown")
        XCTAssertTrue(app.buttons["note.Work/Atlas.v2.markdown"].firstMatch
            .wait(for: \.isSelected, toEqual: true, timeout: 5))
        verifyTitle("Atlas", in: editor, stage: "Explicit selection")
        navigate("Go Back")
        XCTAssertTrue(first.wait(for: \.isSelected, toEqual: true, timeout: 5))
        verifyTitle("North Star", in: editor, stage: "Back to the initial selection")
    }

    func testChoosingAnotherRowSupersedesTheOpeningRead() throws {
        try startInbox(holdingFirstRead: true)
        let cancel = app.buttons["note.read.cancel"].firstMatch
        XCTAssertTrue(cancel.waitForExistence(timeout: 12))
        capture("Waiting for first note")
        tap("note.Work/Atlas.v2.markdown")
        XCTAssertTrue(cancel.waitForNonExistence(timeout: 5))
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 5))
        verifyTitle("Atlas", in: editor, stage: "Selection during launch")
        XCTAssertFalse(app.staticTexts["No note selected"].firstMatch.exists)
    }

    func testCancelInitialReadLeavesTheListAvailable() throws {
        try startInbox(holdingFirstRead: true)
        tap("note.read.cancel")
        let empty = app.staticTexts["No note selected"].firstMatch
        XCTAssertTrue(empty.waitForExistence(timeout: 5))
        XCTAssertFalse(app.textViews["note-text"].firstMatch.exists)
        capture("Canceled the initial read")
        tap("note.Work/Atlas.v2.markdown")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 5))
        verifyTitle("Atlas", in: editor, stage: "Opening after cancellation")
    }
}

// MARK: - Divider gestures

extension TabletPaneFlowTests {
    func testShortDividerDragsResizeTheListWithoutChangingTheNote() throws {
        let previous = device.orientation
        defer { device.orientation = previous }
        device.orientation = .landscapeLeft
        app.launch()
        try XCTSkipUnless(app.frame.width >= 1130)
        let original = app.initialDocument()
        let divider = app.descendants(matching: .any)["tablet.divider"].firstMatch
        XCTAssertTrue(divider.waitForExistence(timeout: 5))
        let start = divider.frame.midX
        drag(to: start + 35)
        XCTAssertEqual(divider.frame.midX, start + 35, accuracy: 5)
        XCTAssertTrue(app.buttons["sidebar.Inbox"].firstMatch.isHittable)
        app.verifyDocument(original)
        capture("Wider note list")
        drag(to: start)
        XCTAssertEqual(divider.frame.midX, start, accuracy: 5)
        app.verifyDocument(original)
    }

    func testDividerMovesBothStagesWithoutLosingTheEditor() {
        let previous = device.orientation
        defer { device.orientation = previous }
        device.orientation = .landscapeLeft
        app.launch()
        tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        let title = "Pane test"
        XCTAssertTrue(app.buttons["note.done"].firstMatch.waitForExistence(timeout: 6))
        editor.typeText(title)
        verifyTitle(title, in: editor, stage: "Before dismissing the keyboard")
        tap("note.done")
        verifyTitle(title, in: editor, stage: "Before dragging the divider")
        let full = editor.frame.width
        if app.frame.width >= 904 {
            drag(to: 340)
            let sidebar = app.buttons["sidebar.Inbox"].firstMatch
            XCTAssertTrue(sidebar.wait(for: \.isHittable, toEqual: false, timeout: 3))
            // The normal-width text column stops expanding at 820 pt on large iPads.
            XCTAssertGreaterThan(editor.frame.width, min(820, full + 35) - 3)
        }
        XCTAssertTrue(app.buttons["library.compose"].firstMatch.isHittable)
        verifyTitle(title, in: editor, stage: "List and editor")
        drag(to: 48)
        XCTAssertTrue(app.buttons["library.compose"].firstMatch.waitForNonExistence(timeout: 2))
        verifyTitle(title, in: editor, stage: "Editor only")
        drag(to: 576)
        let destination = app.frame.width >= 904 ? "library.compose" : "sidebar.Inbox"
        // The drag ends before the snap animation publishes the interactive stage.
        let restored = app.buttons[destination].firstMatch
        XCTAssertTrue(restored.wait(for: \.isHittable, toEqual: true, timeout: 2))
        XCTAssertEqual(editor.frame.width, full, accuracy: 3)
        verifyTitle(title, in: editor, stage: "Restored library")
    }
}
