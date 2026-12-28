import XCTest

@MainActor
final class TabletKeyboardTests: XCTestCase {
    let app = XCUIApplication()
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var compose: XCUIElement { app.buttons["library.compose"].firstMatch }
    private var search: XCUIElement { app.buttons["library.search"].firstMatch }
    private var bold: XCUIElement { app.buttons["Bold"].firstMatch }

    override func setUpWithError() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad)
        continueAfterFailure = false
        // Set the initial orientation without rotating the previous test's keyboard.
        if app.state != .notRunning { app.terminate() }
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    }

    func testListControlsStayAboveTheEditorKeyboard() throws {
        try checkKeyboard(.portrait)
    }

    func testLandscapeRetainsListControlsAndEditingPosition() throws {
        try checkKeyboard(.landscapeLeft)
    }

    func testSearchAboveKeyboardReturnsToTheSameDraft() {
        checkSearch {
            app.buttons["Cancel"].firstMatch.tap()
        }
    }

    func testKeyboardDismissalOfSearchReturnsToTheSameDraft() {
        checkSearch {
            // Switch XCTest from software typing to hardware key events.
            app.typeKey(.rightArrow, modifierFlags: [])
            app.typeKey(".", modifierFlags: .command)
        }
    }

    private func checkSearch(dismiss: () -> Void) {
        app.launch()
        let title = startDraft()
        checkTools("Before search")
        search.tap()
        let field = app.searchFields["Search notes"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 7))
        capture("Search presented from list")
        dismiss()
        XCTAssertTrue(field.waitForNonExistence(timeout: 6))
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        XCTAssertTrue((editor.value as? String)?.contains(title + "\nSea") == true)
        // Cancel already dismissed Quick Open. Done would close the editor keyboard.
        app.typeText("side")
        XCTAssertTrue((editor.value as? String)?.contains(title + "\nSeaside") == true)
        capture("Draft after search")
    }

    func testComposeAboveKeyboardSavesPreviousDraft() throws {
        app.launch()
        let title = startDraft()
        checkTools("Before second note")
        createAndReopen(firstTitle: title)
    }

    func testComposeDuringAutomaticRenameOpensOneNewDraft() {
        app.launchEnvironment["TOLARIA_DELAY_AUTO_NAME"] = "1"
        app.launch()
        let title = startDraft()
        let filename = app.buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(filename.wait(for: \.isEnabled, toEqual: false, timeout: 8))
        XCTAssertTrue(compose.isHittable)
        editor.typeText("shore")
        capture("While naming the first note")
        XCTAssertFalse(filename.isEnabled)
        createAndReopen(firstTitle: title, body: "Seashore")
    }

    private func createAndReopen(firstTitle title: String, body: String = "Sea") {
        compose.tap()
        let empty = NSPredicate(format: "NOT (value CONTAINS %@)", title)
        let opened = XCTNSPredicateExpectation(predicate: empty, object: editor)
        XCTAssertEqual(XCTWaiter.wait(for: [opened], timeout: 7), .completed)
        let second = "Other " + UUID().uuidString.prefix(6)
        editor.typeText(second)
        closeKeyboard()
        app.terminate()
        app.launch()
        let next = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", second))
        XCTAssertTrue(next.firstMatch.waitForExistence(timeout: 12))
        XCTAssertEqual(next.count, 1)
        let row = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 12))
        row.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        XCTAssertTrue((editor.value as? String)?.contains(title + "\n" + body) == true)
        capture("Reopened first note")
    }

    func testDismissSoftwareKeyboardWithoutChangingTheSelectedRow() {
        app.launch()
        let title = startDraft()
        let row = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 7))
        checkTools("Software keyboard")
        let keys = app.keyboards.firstMatch
        XCTAssertTrue(keys.exists)
        XCTAssertGreaterThan(keys.frame.intersection(app.frame).height, 150)
        let anchor = row.frame
        closeKeyboard()
        XCTAssertEqual(row.frame.minY, anchor.minY, accuracy: 3)
        XCTAssertTrue((editor.value as? String)?.contains(title + "\nSea") == true)
        capture("Software keyboard dismissed")
    }

    func testRotationKeepsDraftAndCaretWhileTyping() {
        let device = XCUIDevice.shared
        let previous = device.orientation
        defer { device.orientation = previous }
        device.orientation = .portrait
        app.launch()
        let title = startDraft()
        checkTools("Portrait before turning")
        device.orientation = .landscapeLeft
        checkTools("Landscape after turning")
        editor.typeText("shore")
        device.orientation = .portrait
        checkTools("Portrait after turning back")
        editor.typeText("!")
        XCTAssertTrue((editor.value as? String)?.contains(title + "\nSeashore!") == true)
        closeKeyboard()
        capture("Same note after rotation")
    }

    private func startDraft() -> String {
        XCTAssertTrue(compose.waitForExistence(timeout: 12))
        compose.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        let title = "Harbor " + UUID().uuidString.prefix(6)
        XCTAssertTrue(bold.wait(for: \.isHittable, toEqual: true, timeout: 6))
        editor.typeText(title + "\nSea")
        XCTAssertTrue((editor.value as? String)?.contains(title + "\nSea") == true, "Initial draft")
        return title
    }

    private func closeKeyboard() {
        app.buttons["note.done"].firstMatch.tap()
        XCTAssertTrue(bold.waitForNonExistence(timeout: 6))
        XCTAssertTrue(compose.wait(for: \.isHittable, toEqual: true, timeout: 5))
    }

    private func checkKeyboard(_ orientation: UIDeviceOrientation) throws {
        let device = XCUIDevice.shared
        let previous = device.orientation
        defer { device.orientation = previous }
        device.orientation = orientation
        app.launch()
        XCTAssertTrue(compose.waitForExistence(timeout: 12))
        let initial = compose.frame
        let title = startDraft()
        let predicate = NSPredicate(format: "label CONTAINS %@", title)
        let row = app.buttons.containing(predicate).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 7))
        let anchor = row.frame
        checkTools("Typing")
        if app.frame.width >= 904 {
            let sidebar = app.buttons["tablet.hideSidebar"].firstMatch
            XCTAssertTrue(sidebar.isHittable)
            XCTAssertLessThanOrEqual(sidebar.frame.maxY, bold.frame.minY + 2)
        }
        editor.typeKey(.leftArrow, modifierFlags: [])
        checkTools("After arrow")
        XCTAssertEqual(row.frame.minY, anchor.minY, accuracy: 3)
        app.typeKey("r", modifierFlags: [])
        XCTAssertTrue((editor.value as? String)?.contains("Sera") == true)
        closeKeyboard()
        XCTAssertEqual(compose.frame.maxY, initial.maxY, accuracy: 3)
        XCTAssertTrue(search.isHittable && compose.isHittable)
        capture("Keyboard dismissed")
    }

    private func checkTools(_ stage: String) {
        let visible = NSPredicate { [self] _, _ in
            MainActor.assumeIsolated {
                let top = bold.frame.minY
                return top > 0 && top < app.frame.maxY &&
                    search.isHittable && compose.isHittable && compose.frame.maxY <= top + 2
            }
        }
        let ready = XCTNSPredicateExpectation(predicate: visible, object: app)
        XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 5), .completed, stage)
        capture(stage)
        let keyboard = app.keyboards.firstMatch
        let top = bold.frame.minY
        for button in [search, compose] {
            print(stage, button.identifier, button.frame, "toolbar", bold.frame,
                  "keyboard", keyboard.exists ? keyboard.frame : .zero)
            XCTAssertTrue(button.isHittable, stage)
            XCTAssertLessThanOrEqual(button.frame.maxY, top + 2, stage)
        }
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
