import XCTest

@MainActor
extension XCUIApplication {
    // The pending read's Cancel button also starts with "note.".
    var markdownRows: XCUIElementQuery {
        buttons.matching(NSPredicate(
            format: "identifier BEGINSWITH 'note.' AND " +
                "(identifier ENDSWITH[c] '.md' OR identifier ENDSWITH[c] '.markdown')"
        ))
    }

    // At launch a split window shows a document beside the list. A stack shows only the list.
    func initialDocument() -> String? {
        XCTAssertTrue(buttons["library.more"].firstMatch.waitForExistence(timeout: 12))
        guard buttons["tablet.toggleList"].firstMatch.exists else { return nil }
        let file = buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(file.waitForExistence(timeout: 6))
        return file.label
    }

    func verifyDocument(_ expected: String?) {
        guard let expected else {
            XCTAssertFalse(textViews["note-text"].firstMatch.exists)
            return
        }
        let file = buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(file.wait(for: \.label, toEqual: expected, timeout: 5))
        XCTAssertTrue(textViews["note-text"].firstMatch.exists)
    }
}

@MainActor
final class LibraryFlowTests: XCTestCase {
    let app = XCUIApplication()

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
    }

    func testPhoneLaunchKeepsTheListUntilANoteIsChosen() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .phone)
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_START_FIXTURE"] == "1")
        let first = app.buttons["note.Work/Old draft.md"].firstMatch
        XCTAssertTrue(first.waitForExistence(timeout: 12))
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 5))
        XCTAssertFalse(first.isSelected)
        XCTAssertFalse(app.textViews["note-text"].firstMatch.exists)
        capture("Phone starts on the list")
        app.buttons["note.Work/Atlas.v2.markdown"].firstMatch.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 5))
        XCTAssertTrue((editor.value as? String)?.contains("Atlas") == true)
        capture("Phone opens the chosen note")
    }

    private func sample(_ name: String) throws -> XCUIElement {
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.waitForExistence(timeout: 20))
        let row = app.buttons["note." + name + ".md"].firstMatch
        let cell = NSPredicate(format: "identifier BEGINSWITH 'note.'")
        let list = app.collectionViews.containing(cell).firstMatch
        // A reused simulator can put a guide beyond the initial 48-row window.
        // Keep the search in the list and correct for a swipe past the guide.
        let deadline = ContinuousClock.now.advanced(by: .seconds(75))
        repeat {
            if visible(row, above: compose) { return row }
            let target = list.exists ? list : app
            reveal(row, in: target)
        } while ContinuousClock.now < deadline
        return try XCTUnwrap(visible(row, above: compose) ? row : nil, "Sample row unavailable: " + name)
    }

    private func visible(_ row: XCUIElement, above compose: XCUIElement) -> Bool {
        // XCTest can hit a sliver of an offscreen cell but presses its obscured center.
        guard row.exists, row.isHittable else { return false }
        let frame = row.frame
        let header = app.navigationBars.firstMatch
        let top = header.exists ? header.frame.maxY : app.frame.minY
        return !frame.isEmpty && frame.midY > top && frame.midY < compose.frame.minY
    }

    private func reveal(_ row: XCUIElement, in list: XCUIElement) {
        // A cell hidden under the navigation bar still has a positive Y in the list.
        // Once the guide is nearby, move it toward the center in smaller steps.
        guard row.exists, !row.frame.isEmpty else {
            list.swipeUp(velocity: 950)
            return
        }
        let frame = row.frame
        let bounds = list.frame
        if frame.midY < bounds.midY {
            capture("Guide center \(Int(frame.midY)) above list center \(Int(bounds.midY))")
            list.swipeDown(velocity: 550)
        } else {
            list.swipeUp(velocity: 550)
        }
    }

    func testScrollAndHoldSelectsWithoutOpeningTheNote() throws {
        let original = app.initialDocument()
        let row = try sample("tolaria-editor")
        capture("Visible guide before selection")
        row.selectFromPreview(in: app)
        let done = app.buttons["Done"].firstMatch
        XCTAssertTrue(done.waitForExistence(timeout: 4))
        XCTAssertTrue(app.buttons["Archive selected notes"].firstMatch.isEnabled)
        app.verifyDocument(original)
        capture("Selected after scroll")
        let guide = NSPredicate(format: "label CONTAINS %@", "The editor is where you write")
        let matches = app.collectionViews.descendants(matching: .any).matching(guide)
        let visible = matches.allElementsBoundByIndex.contains { $0.isHittable }
        if !visible { add(XCTAttachment(string: app.debugDescription)) }
        XCTAssertTrue(visible, "The selected guide should stay in view")
        done.tap()
        XCTAssertTrue(app.buttons["library.compose"].firstMatch.waitForExistence(timeout: 4))
        capture("Guide after leaving selection")
        XCTAssertTrue(row.isHittable, "Done should preserve the scroll position")
    }

    func testOpenInspectAndReturn() throws {
        let row = try sample("tolaria-editor")
        capture("Library")
        row.tap()
        let properties = app.buttons["note.properties"].firstMatch
        XCTAssertTrue(properties.waitForExistence(timeout: 8))
        capture("Editor")
        properties.tap()
        XCTAssertTrue(app.buttons["inspector.add"].firstMatch.waitForExistence(timeout: 5))
        capture("Properties")
        app.buttons["inspector.close"].firstMatch.tap()
        XCTAssertTrue(properties.waitForExistence(timeout: 5))
    }

    func testFilenameCancelKeepsEditorAndPropertiesAvailable() throws {
        let row = try sample("tolaria-editor")
        row.tap()
        let title = app.buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(title.waitForExistence(timeout: 8))
        for _ in 0..<2 {
            title.tap()
            let cancel = app.buttons["editor-filename-cancel"].firstMatch
            XCTAssertTrue(cancel.waitForExistence(timeout: 5))
            cancel.tap()
            XCTAssertTrue(title.waitForExistence(timeout: 5))
        }
        app.buttons["note.properties"].firstMatch.tap()
        XCTAssertTrue(app.buttons["inspector.add"].firstMatch.waitForExistence(timeout: 5))
    }

    func testTabletInspectorKeepsTheNoteVisibleThroughRotation() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad)
        let device = XCUIDevice.shared
        let previous = device.orientation
        defer { device.orientation = previous }
        device.orientation = .portrait
        let row = app.buttons.matching(NSPredicate(
            format: "identifier BEGINSWITH 'note.' AND identifier ENDSWITH[c] '.md'"
        )).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 15))
        row.tap()
        let input = app.textViews["note-text"].firstMatch
        XCTAssertTrue(input.waitForExistence(timeout: 8))
        let original = try XCTUnwrap(input.value as? String)
        capture("Portrait with note list")
        app.buttons["note.properties"].firstMatch.tap()
        let close = app.buttons["inspector.close"].firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 5))
        checkWorkspace(input, title: "Properties beside note in portrait")
        device.orientation = .landscapeLeft
        checkWorkspace(input, title: "Properties beside note in landscape")
        device.orientation = .portrait
        checkWorkspace(input, title: "Properties after rotating back")
        close.tap()
        let search = app.buttons["library.search"].firstMatch
        XCTAssertTrue(search.wait(for: \.isHittable, toEqual: true, timeout: 5))
        XCTAssertEqual(input.value as? String, original)
        capture("List restored beside same note")
    }

    private func checkWorkspace(_ input: XCUIElement, title: String) {
        let bar = app.navigationBars["Properties"].firstMatch
        let search = app.buttons["library.search"].firstMatch
        let fits = NSPredicate { _, _ in
            MainActor.assumeIsolated {
                input.isHittable && input.frame.width >= 328 && input.frame.maxX <= bar.frame.minX + 1
            }
        }
        let visible = XCTNSPredicateExpectation(predicate: fits, object: input)
        let result = XCTWaiter.wait(for: [visible], timeout: 6)
        capture(title)
        XCTAssertEqual(result, .completed)
        let swapped = app.frame.width < 930 ? (app.frame.width * 0.344).rounded() : 0
        XCTAssertLessThanOrEqual(bar.frame.width, max(310, swapped) + 1)
        XCTAssertEqual(search.exists && search.isHittable, app.frame.width >= 930)
    }

    func testComposeProjectWithEmptyTaskList() throws {
        try XCTSkipIf(UIDevice.current.userInterfaceIdiom != .phone)
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.waitForExistence(timeout: 20))
        app.navigationBars.buttons.firstMatch.tap()
        let projects = app.buttons["sidebar.Project"].firstMatch
        XCTAssertTrue(projects.waitForExistence(timeout: 5))
        projects.tap()
        XCTAssertTrue(compose.waitForExistence(timeout: 5))
        compose.tap()
        let input = app.textViews["note-text"].firstMatch
        XCTAssertTrue(input.waitForExistence(timeout: 8))
        input.typeText("First light")
        XCTAssertTrue((input.value as? String)?.contains("# First light") == true)
        capture("Project")
    }

    func testCreateEditAndReopen() {
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.waitForExistence(timeout: 20))
        compose.tap()
        let editor = app.textViews.firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        let title = "Offline " + UUID().uuidString.prefix(6)
        let entry = title + "\nRemember the details."
        editor.typeText(entry)
        capture("Writing")
        XCTAssertTrue((editor.value as? String)?.contains("# " + entry) == true)
        app.buttons["note.done"].firstMatch.tap()
        if UIDevice.current.userInterfaceIdiom == .phone { app.navigationBars.buttons.firstMatch.tap() }
        let row = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 8))
        app.terminate()
        app.launch()
        XCTAssertTrue(row.waitForExistence(timeout: 20))
        row.tap()
        XCTAssertTrue(app.textViews.firstMatch.waitForExistence(timeout: 8))
        XCTAssertTrue((app.textViews.firstMatch.value as? String)?.contains("# " + entry) == true)
    }

    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}

@MainActor
final class StartupInteractionTests: XCTestCase {
    let app = XCUIApplication()
    let meeting = "note.Work/Launch meeting.md"

    override func setUpWithError() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_STARTUP_INTERACTION"] == "1",
                          "Requires a disposable copy of Personal with the long Launch meeting")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(app.buttons[meeting].firstMatch.waitForExistence(timeout: 20))
    }

    func testOnePressAcrossPreparationOpensTheChosenNote() throws {
        try relaunchWithPreview()
        let row = app.buttons[meeting].firstMatch
        XCTAssertTrue(row.isHittable)
        capture("Cached meeting")
        row.press(forDuration: 6)
        capture("Released meeting")
        assertMeeting()
    }

    func testOnePressAcrossPreparationCreatesOneEditableNote() throws {
        try relaunchWithPreview()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.isHittable)
        capture("Cached creation")
        compose.press(forDuration: 6)
        capture("Released creation")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        editor.typeText("Morning train")
        XCTAssertTrue((editor.value as? String)?.contains("# Morning train") == true)
        app.buttons["note.done"].firstMatch.tap()
        capture("Edited new note")
    }

    func testSearchWaitsForTheLiveVault() throws {
        try relaunchWithPreview()
        let search = app.buttons["library.search"].firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 2))
        search.tap()
        let field = app.searchFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.typeText("Launch meeting")
        let found = app.buttons["Launch meeting, Work/Launch meeting.md"].firstMatch
        XCTAssertTrue(found.waitForExistence(timeout: 4))
        capture("Search after preparation")
        found.tap()
        assertMeeting()
    }

    func testCanceledPressDoesNotSelectTheMeeting() throws {
        let original = app.initialDocument()
        try relaunchWithPreview()
        let row = app.buttons[meeting].firstMatch
        let start = row.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        let end = start.withOffset(CGVector(dx: 0, dy: 175))
        start.press(forDuration: 6, thenDragTo: end)
        XCTAssertTrue(app.buttons["startup.browse"].firstMatch.waitForNonExistence(timeout: 8))
        XCTAssertTrue(app.buttons["library.search"].firstMatch.waitForExistence(timeout: 5))
        app.verifyDocument(original)
        capture("Canceled selection")
        row.tap()
        assertMeeting()
    }

    func testFirstTapAfterLaunchOpensOnlyTheChosenNote() {
        for _ in 0..<4 {
            app.terminate()
            app.launch()
            let row = app.buttons[meeting].firstMatch
            XCTAssertTrue(row.waitForExistence(timeout: 12))
            row.tap()
            assertMeeting()
        }
    }

    private func relaunchWithPreview() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_DELAYED_PREVIEW"] == "1",
                          "Requires a Debug simulator build with a controlled preparation delay")
        app.terminate()
        app.launchEnvironment["TOLARIA_PREPARATION_DELAY_MS"] = "6000"
        app.launch()
        XCTAssertTrue(app.buttons["startup.browse"].firstMatch.waitForExistence(timeout: 4))
        XCTAssertFalse(app.textViews["note-text"].firstMatch.exists)
    }

    private func assertMeeting() {
        let input = app.textViews["note-text"].firstMatch
        XCTAssertTrue(input.waitForExistence(timeout: 9))
        XCTAssertTrue((input.value as? String)?.contains("Station 110") == true)
        XCTAssertEqual(app.buttons["editor-filename-action"].firstMatch.label, "Launch meeting.md")
        capture("Live meeting")
    }

    func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
