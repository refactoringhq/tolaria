import XCTest

@MainActor
final class InlineToolbarTests: XCTestCase {
    let app = XCUIApplication()
    private var noteID = "note.Trip plan.md"

    func testEmptyPasteLeavesSelectionIntact() throws {
        let editor = try preparePaste("", raw: false)
        let original = try XCTUnwrap(editor.value as? String)
        paste("Empty")
        capture("After empty paste")
        XCTAssertEqual(editor.value as? String, original)
        editor.typeText("here")
        XCTAssertEqual(editor.value as? String, original.replacingOccurrences(of: "draft", with: "here"))
        restore(editor, original: original, mode: "Empty")
    }

    func testStyledPasteReplacesOnlyTheSelection() throws {
        try checkReplacement(raw: false)
    }

    func testRawPasteReplacesOnlyTheSelection() throws {
        try checkReplacement(raw: true)
    }

    func testRawUndoSurvivesTerminationBeforeTypingTimer() throws {
        let editor = try prepareHistory(raw: true)
        tap("note.undo")
        try reopen(editor, expected: "Plan draft for Friday.", action: "Raw Undo")
    }

    func testStyledRedoSurvivesTerminationBeforeTypingTimer() throws {
        noteID = "note.Dinner plans.md"
        let editor = try prepareHistory(raw: false)
        tap("note.undo")
        tap("note.done")
        XCTAssertTrue(app.buttons["note.done"].firstMatch.waitForNonExistence(timeout: 5))
        capture("Before styled Redo")
        focusWord(editor, raw: false)
        tap("note.redo")
        app.launchEnvironment["TOLARIA_TEST_PASTE"] = "draft"
        try reopen(editor, expected: "Plan dinner for Friday.", action: "Styled Redo")
        focusWord(editor, raw: false).doubleTap()
        paste("Restore fixture")
        tap("note.done")
        XCTAssertTrue(try XCTUnwrap(editor.value as? String).hasPrefix("Plan draft for Friday."))
    }

    func testUndoDuringTransferRetiresSupersededDraft() throws {
        app.launchEnvironment["TOLARIA_TEST_TRANSFER"] = "1"
        let editor = try prepareHistory(raw: false)
        capture("Saved transfer paste")
        tap("note.undo")
        app.launchEnvironment["TOLARIA_TEST_TRANSFER"] = nil
        try reopen(editor, expected: "Plan draft for Friday.", action: "Transfer Undo")
    }

    func testUndoAndBackgroundBeforeRelaunch() throws {
        let editor = try prepareHistory(raw: false, hold: false)
        tap("note.undo")
        XCTAssertTrue(try XCTUnwrap(editor.value as? String).hasPrefix("Plan draft for Friday."))
        XCUIDevice.shared.press(.home)
        XCTAssertTrue(app.wait(for: .runningBackground, timeout: 5))
        try reopen(editor, expected: "Plan draft for Friday.", action: "Background Undo")
    }

    private func prepareHistory(raw: Bool, hold: Bool = true) throws -> XCUIElement {
        // The timer cannot accidentally make this test pass. Commit the paste separately
        // so the original word on relaunch can only come from the subsequent Undo.
        let standard = ProcessInfo.processInfo.environment["TOLARIA_NORMAL_TIMER"] == "1"
        app.launchEnvironment["TOLARIA_HOLD_TYPING_SAVE"] = hold && !standard ? "1" : "0"
        let editor = try preparePaste("dinner", raw: raw)
        paste(raw ? "Raw history" : "Styled history")
        XCTAssertTrue(try XCTUnwrap(editor.value as? String).hasPrefix("Plan dinner for Friday."))
        tap("note.done")
        XCTAssertTrue(app.buttons["note.done"].firstMatch.waitForNonExistence(timeout: 5))
        capture(raw ? "Saved raw paste" : "Saved styled paste")
        focusWord(editor, raw: raw)
        return editor
    }

    private func reopen(_ editor: XCUIElement, expected: String, action: String) throws {
        let body = expected + "\n\nMeet outside the station at nine.\n"
        if app.state == .runningForeground {
            XCTAssertEqual(try XCTUnwrap(editor.value as? String), body)
        }
        app.terminate()
        app.launch()
        tap(noteID)
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        capture(action + " after relaunch")
        XCTAssertEqual(try XCTUnwrap(editor.value as? String), body)
    }

    private func checkReplacement(raw: Bool) throws {
        let text = "Café 🗺️\n  Next stop"
        let editor = try preparePaste(text, raw: raw)
        let original = try XCTUnwrap(editor.value as? String)
        let mode = raw ? "Raw" : "Styled"
        paste(mode)
        capture(mode + " replacement")
        XCTAssertEqual(editor.value as? String, original.replacingOccurrences(of: "draft", with: text))
        restore(editor, original: original, mode: mode)
    }

    private func restore(_ editor: XCUIElement, original: String, mode: String) {
        tap("note.undo")
        XCTAssertEqual(editor.value as? String, original)
        tap("note.done")
        XCTAssertTrue(app.buttons["note.done"].firstMatch.waitForNonExistence(timeout: 5))
        XCTAssertEqual(editor.value as? String, original)
        capture(mode + " paste restored")
    }

    private func preparePaste(_ text: String, raw: Bool) throws -> XCUIElement {
        #if !DEBUG || !targetEnvironment(simulator)
        throw XCTSkip("Requires a debug simulator and a private pasteboard")
        #else
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_PASTE_FIXTURE"] == "1")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_TEST_PASTE"] = text
        app.launch()
        tap(noteID)
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        if raw {
            tap("note.more")
            tap("Open the raw editor")
            XCTAssertTrue(app.buttons["note.metadata"].firstMatch.waitForNonExistence(timeout: 5))
        }
        XCTAssertTrue(try XCTUnwrap(editor.value as? String).hasPrefix("Plan draft for Friday."))
        focusWord(editor, raw: raw).doubleTap()
        return editor
        #endif
    }

    @discardableResult
    private func focusWord(_ editor: XCUIElement, raw: Bool) -> XCUICoordinate {
        // The raw editor uses a wider monospaced font. Aim inside “draft” on both devices.
        let word = editor.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: raw ? 108 : 85, dy: 15))
        word.tap()
        let more = app.buttons["More formatting"].firstMatch
        let tip = NSPredicate(format: "label CONTAINS %@", "sliding your finger across the letters")
        // The first-use keyboard sheet can arrive after the text view takes focus.
        if app.staticTexts.matching(tip).firstMatch.waitForExistence(timeout: 3) {
            tap("Continue")
        }
        XCTAssertTrue(more.wait(for: \.isHittable, toEqual: true, timeout: 8))
        return word
    }

    private func tap(_ name: String) {
        let matches = app.buttons.matching(NSPredicate(format: "identifier == %@ OR label == %@", name, name))
        XCTAssertTrue(matches.firstMatch.waitForExistence(timeout: 12), name)
        let button = matches.allElementsBoundByIndex.first(where: { $0.isHittable }) ?? matches.firstMatch
        XCTAssertTrue(button.wait(for: \.isHittable, toEqual: true, timeout: 5), name)
        button.tap()
    }

    private func paste(_ mode: String) {
        tap("More formatting")
        capture(mode + " paste menu")
        tap("Paste without formatting")
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }

    func testLeavingBoldContinuesInPlainText() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.waitForExistence(timeout: 12))
        compose.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        editor.typeText("Shopping\n")
        try toggleBold()
        editor.typeText("Tea")
        try toggleBold()
        editor.typeText(" please")
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = "Plain text follows bold"
        attachment.lifetime = .keepAlways
        add(attachment)
        let text = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(text.contains("**Tea** please"), text)
        XCTAssertEqual(text.filter { $0 == "*" }.count, 4)
    }

    private func toggleBold() throws {
        let buttons = app.buttons.matching(identifier: "Bold")
        if let quick = buttons.allElementsBoundByIndex.first(where: { $0.isHittable }) {
            quick.tap()
            return
        }
        let menu = app.buttons["Text formatting"].firstMatch
        XCTAssertTrue(menu.waitForExistence(timeout: 4))
        menu.tap()
        XCTAssertTrue(buttons.firstMatch.waitForExistence(timeout: 4))
        try XCTUnwrap(buttons.allElementsBoundByIndex.first(where: { $0.isHittable })).tap()
    }
}
