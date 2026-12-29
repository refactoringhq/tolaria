import XCTest

@MainActor
final class InlineToolbarTests: XCTestCase {
    let app = XCUIApplication()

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
        tap("note.Trip plan.md")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        if raw {
            tap("note.more")
            tap("Open the raw editor")
            XCTAssertTrue(app.buttons["note.metadata"].firstMatch.waitForNonExistence(timeout: 5))
        }
        XCTAssertTrue(try XCTUnwrap(editor.value as? String).hasPrefix("Plan draft for Friday."))
        // The raw editor uses a wider monospaced font. Aim inside “draft” on both devices.
        let word = editor.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: raw ? 108 : 85, dy: 15))
        word.tap()
        let more = app.buttons["More formatting"].firstMatch
        XCTAssertTrue(more.wait(for: \.isHittable, toEqual: true, timeout: 8))
        word.doubleTap()
        return editor
        #endif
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
        let menu = app.buttons["Formatting"].firstMatch
        XCTAssertTrue(menu.waitForExistence(timeout: 4))
        menu.tap()
        XCTAssertTrue(buttons.firstMatch.waitForExistence(timeout: 4))
        try XCTUnwrap(buttons.allElementsBoundByIndex.first(where: { $0.isHittable })).tap()
    }
}
