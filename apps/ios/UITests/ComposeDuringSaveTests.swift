import XCTest

@MainActor
final class ComposeDuringSaveTests: XCTestCase {
    private let app = XCUIApplication()
    private var phone: Bool { UIDevice.current.userInterfaceIdiom == .phone }
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var filename: XCUIElement { app.buttons["editor-filename-action"].firstMatch }
    private var compose: XCUIElement { app.buttons["library.compose"].firstMatch }
    private var cancel: XCUIElement { app.buttons["note.create.cancel"].firstMatch }
    private var draft: XCUIElement {
        app.textViews.matching(NSPredicate(format: "value == %@", "\n# \n\n")).firstMatch
    }
    private var done: XCUIElement { app.buttons["note.done"].firstMatch }

    override func setUpWithError() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_COMPOSE_SAVE"] == "1")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_HOLD_TYPING_SAVE"] = "1"
    }

    private func open(_ name: String) {
        let row = app.buttons["note." + name].firstMatch
        XCTAssertTrue(row.wait(for: \.isHittable, toEqual: true, timeout: 14))
        row.tap()
        XCTAssertTrue(filename.wait(for: \.label, toEqual: name, timeout: 7))
    }

    private func beginSave(_ name: String, text: String, autosave: Bool = false) {
        if autosave { app.launchEnvironment["TOLARIA_HOLD_TYPING_SAVE"] = "0" }
        app.launchEnvironment["TOLARIA_SLOW_SAVE_PATH"] = name
        app.launch()
        open(name)
        editor.tap()
        XCTAssertTrue(done.waitForExistence(timeout: 5))
        // Tap past the end of the single line after the keyboard has settled.
        editor.coordinate(withNormalizedOffset: CGVector(dx: 0.75, dy: 0.35)).tap()
        editor.typeText(" at low tide")
        XCTAssertEqual(editor.value as? String, text + " at low tide")
        if phone {
            app.navigationBars.buttons.firstMatch.tap()
        } else if !autosave {
            editor.typeKey(.rightArrow, modifierFlags: [])
            app.typeKey("s", modifierFlags: .command)
            XCTAssertTrue(filename.wait(for: \.isEnabled, toEqual: false, timeout: 3))
        }
        XCTAssertTrue(compose.wait(for: \.isHittable, toEqual: true, timeout: 3))
    }

    private func restart() {
        app.terminate()
        app.launchEnvironment = [:]
        app.launch()
    }

    func testOneTapDuringSaveOpensOneDraftAndRetainsBothNotes() {
        beginSave("Guide.md", text: "Sea grass")
        capture("While saving")
        compose.tap()
        capture("After tap")
        let offeredCancel = cancel.wait(for: \.isHittable, toEqual: true, timeout: 3)
        capture("Waiting for save")
        let opened = draft.waitForExistence(timeout: 10)
        capture("After saving")
        XCTAssertTrue(opened)
        XCTAssertTrue(offeredCancel)
        XCTAssertFalse(cancel.exists)
        XCTAssertTrue(done.waitForExistence(timeout: 4))
        editor.typeText("Lagoon\nMorning walk")
        capture("New note")
        if phone {
            app.navigationBars.buttons.firstMatch.tap()
        } else {
            open("Guide.md")
        }
        let lagoon = app.buttons["note.lagoon.md"].firstMatch
        XCTAssertTrue(lagoon.waitForExistence(timeout: 10))
        restart()
        open("lagoon.md")
        XCTAssertEqual(editor.value as? String, "\n# Lagoon\nMorning walk\n\n")
        capture("Reopened new note")
        if phone { app.navigationBars.buttons.firstMatch.tap() }
        open("Guide.md")
        XCTAssertEqual(editor.value as? String, "Sea grass at low tide")
        capture("Reopened original")
    }

    func testLaterSelectionCancelsWaitingCreation() {
        beginSave("Tide.md", text: "Tide pools")
        compose.tap()
        XCTAssertTrue(cancel.wait(for: \.isHittable, toEqual: true, timeout: 3))
        open("Blank.md")
        XCTAssertFalse(done.exists)
        XCTAssertFalse(cancel.exists)
        capture("Later selection")
        restart()
        open("Tide.md")
        XCTAssertEqual(editor.value as? String, "Tide pools at low tide")
    }

    func testCancellingNewNoteStillSavesTheOriginal() {
        beginSave("Shells.md", text: "Sea shells", autosave: true)
        compose.tap()
        XCTAssertTrue(cancel.wait(for: \.isHittable, toEqual: true, timeout: 3))
        cancel.tap()
        XCTAssertTrue(cancel.waitForNonExistence(timeout: 2))
        XCTAssertFalse(draft.waitForExistence(timeout: 7))
        capture("Cancelled creation")
        restart()
        open("Shells.md")
        XCTAssertEqual(editor.value as? String, "Sea shells at low tide")
    }

    func testSaveFailureKeepsTheOriginalAndCancelsCreation() {
        app.launchEnvironment["TOLARIA_REHEARSE_UPDATE"] = "1"
        beginSave("Breakers.md", text: "Breakers")
        compose.tap()
        XCTAssertTrue(cancel.wait(for: \.isHittable, toEqual: true, timeout: 3))
        let retry = app.buttons["Retry"].firstMatch
        let ready = retry.wait(for: \.isHittable, toEqual: true, timeout: 10)
        capture("Save failure")
        XCTAssertFalse(app.alerts.firstMatch.exists)
        XCTAssertTrue(ready)
        // XCTest can return 43.999999999999986 points for a 132-pixel button.
        let scale = UIScreen.main.scale
        XCTAssertGreaterThanOrEqual((retry.frame.height * scale).rounded(), 44 * scale)
        XCTAssertGreaterThanOrEqual((retry.frame.width * scale).rounded(), 44 * scale)
        XCTAssertEqual(app.buttons.matching(NSPredicate(format: "label == 'Retry'")).count, 1)
        XCTAssertEqual(filename.label, "Breakers.md")
        XCTAssertEqual(editor.value as? String, "Breakers at low tide")
        retry.tap()
        XCTAssertTrue(retry.wait(for: \.isEnabled, toEqual: false, timeout: 2))
        XCTAssertTrue(retry.waitForNonExistence(timeout: 10))
        XCTAssertEqual(filename.label, "Breakers.md")
        capture("After retry")
        restart()
        open("Breakers.md")
        XCTAssertEqual(editor.value as? String, "Breakers at low tide")
    }

    func testImmediateSecondFailureKeepsRetryAvailable() {
        app.launchEnvironment["TOLARIA_REHEARSE_UPDATE"] = "1"
        app.launchEnvironment["TOLARIA_FAIL_DRAFT_TWICE"] = "1"
        app.launch()
        open("Beach.md")
        editor.tap()
        XCTAssertTrue(done.waitForExistence(timeout: 5))
        editor.coordinate(withNormalizedOffset: CGVector(dx: 0.75, dy: 0.35)).tap()
        editor.typeText(" again")
        XCTAssertEqual(editor.value as? String, "Beach again")
        editor.typeKey(.rightArrow, modifierFlags: [])
        if !phone {
            app.buttons["note.properties"].firstMatch.tap()
            XCTAssertTrue(app.buttons["inspector.close"].firstMatch.waitForExistence(timeout: 6))
        }
        app.typeKey("s", modifierFlags: .command)
        let retry = app.buttons["Retry"].firstMatch
        let visible = retry.wait(for: \.isHittable, toEqual: true, timeout: 5)
        capture("Editor interrupted")
        XCTAssertTrue(visible)
        XCTAssertFalse(app.alerts.firstMatch.exists)
        retry.tap()
        XCTAssertTrue(retry.wait(for: \.isHittable, toEqual: true, timeout: 4))
        XCTAssertTrue(retry.isEnabled)
        XCTAssertNotEqual(retry.value as? String, "Saving editor...")
        capture("Second failure")
        retry.tap()
        XCTAssertTrue(retry.waitForNonExistence(timeout: 5))
        XCTAssertFalse(app.alerts.firstMatch.exists)
        restart()
        open("Beach.md")
        XCTAssertEqual(editor.value as? String, "Beach again")
        capture("Reopened after retry")
    }

    func testCancelledWorkspaceTaskDoesNotStartANewWrite() {
        app.launchEnvironment["TOLARIA_CANCEL_SAVE_TASK"] = "1"
        beginSave("Coast.md", text: "Coast")
        compose.tap()
        XCTAssertTrue(cancel.wait(for: \.isHittable, toEqual: true, timeout: 3))
        XCTAssertTrue(cancel.waitForNonExistence(timeout: 9))
        let opened = draft.waitForExistence(timeout: 3)
        capture("After task cancellation")
        XCTAssertFalse(opened)
        restart()
        open("Coast.md")
        XCTAssertEqual(editor.value as? String, "Coast at low tide")
    }

    func testRetryingAListWriteCannotReviveCancelledCreation() {
        app.launchEnvironment["TOLARIA_HOLD_READ_PATH"] = "Blank.md"
        app.launchEnvironment["TOLARIA_FAIL_FIRST_FLAG_WRITE"] = "1"
        app.launch()
        let held = app.buttons["note.Blank.md"].firstMatch
        XCTAssertTrue(held.wait(for: \.isHittable, toEqual: true, timeout: 14))
        held.tap()
        let loading = app.buttons["note.read.cancel"].firstMatch
        XCTAssertTrue(loading.waitForExistence(timeout: 5))
        let row = app.buttons["note.Tide.md"].firstMatch
        changeFavorite(row, action: "Add to Favorites")
        changeFavorite(row, action: "Remove from Favorites")
        XCTAssertTrue(loading.exists)
        compose.tap()
        let retry = app.alerts.buttons["Retry"].firstMatch
        XCTAssertTrue(retry.waitForExistence(timeout: 8))
        capture("Interrupted list edit")
        retry.tap()
        let created = draft.waitForExistence(timeout: 5)
        capture("List after retry")
        XCTAssertFalse(created)
        XCTAssertFalse(cancel.exists)
        XCTAssertFalse(app.alerts.firstMatch.exists)
    }

    func testTypingDuringAutomaticRenameCanStillCancelCreation() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad)
        app.launchEnvironment["TOLARIA_HOLD_TYPING_SAVE"] = "0"
        app.launchEnvironment["TOLARIA_DELAY_AUTO_NAME"] = "1"
        app.launchEnvironment["TOLARIA_SLOW_SAVE_PATH"] = "harbor.md"
        app.launch()
        XCTAssertTrue(compose.wait(for: \.isHittable, toEqual: true, timeout: 14))
        compose.tap()
        XCTAssertTrue(done.wait(for: \.isHittable, toEqual: true, timeout: 8))
        editor.typeText("Harbor\nSea")
        XCTAssertTrue(filename.wait(for: \.isEnabled, toEqual: false, timeout: 8))
        editor.typeText("shore")
        XCTAssertFalse(filename.isEnabled)
        compose.tap()
        XCTAssertTrue(filename.wait(for: \.label, toEqual: "harbor.md", timeout: 6))
        let waiting = cancel.wait(for: \.isHittable, toEqual: true, timeout: 3)
        capture("Saving under the new name")
        XCTAssertTrue(waiting)
        cancel.tap()
        XCTAssertTrue(cancel.waitForNonExistence(timeout: 3))
        XCTAssertFalse(draft.waitForExistence(timeout: 7))
        restart()
        open("harbor.md")
        XCTAssertEqual(editor.value as? String, "\n# Harbor\nSeashore\n\n")
        capture("Reopened after rename")
    }

    private func changeFavorite(_ row: XCUIElement, action: String) {
        let start = row.coordinate(withNormalizedOffset: CGVector(dx: 0.85, dy: 0.5))
        let end = row.coordinate(withNormalizedOffset: CGVector(dx: 0.43, dy: 0.5))
        start.press(forDuration: 0.05, thenDragTo: end, withVelocity: .default, thenHoldForDuration: 0.15)
        let button = app.buttons[action].firstMatch
        XCTAssertTrue(button.wait(for: \.isHittable, toEqual: true, timeout: 3))
        button.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
