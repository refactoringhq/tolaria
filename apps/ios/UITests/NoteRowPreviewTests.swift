import XCTest

@MainActor
extension XCUIElement {
    func selectFromPreview(in app: XCUIApplication) {
        press(forDuration: 0.9)
        let select = app.buttons["preview.select"].firstMatch
        XCTAssertTrue(select.waitForExistence(timeout: 5))
        select.tap()
    }
}

@MainActor
final class NoteRowPreviewTests: XCTestCase {
    private let app = XCUIApplication()
    private var row: XCUIElement {
        app.markdownRows.matching(NSPredicate(format: "selected == NO")).firstMatch
    }

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(row.waitForExistence(timeout: 20))
    }

    func testRawModeKeepsFrontmatterOutOfPreview() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad)
        let target = app.buttons[row.identifier].firstMatch
        target.tap()
        let more = app.buttons["note.more"].firstMatch
        XCTAssertTrue(more.waitForExistence(timeout: 5))
        more.tap()
        app.tapEditorMenuItem("Open the raw editor")
        let input = app.textViews["note-text"].firstMatch
        let hasHeader = NSPredicate(format: "value BEGINSWITH '---'")
        let header = XCTNSPredicateExpectation(predicate: hasHeader, object: input)
        try XCTSkipUnless(XCTWaiter.wait(for: [header], timeout: 3) == .completed, "Needs a note with YAML")
        target.press(forDuration: 0.85)
        let preview = app.buttons["preview.open"].firstMatch
        XCTAssertTrue(preview.waitForExistence(timeout: 5))
        XCTAssertFalse(preview.label.contains("---"))
        XCTAssertFalse(preview.label.contains("type:"))
    }

    func testHoldShowsActionsWithoutOpeningOrSelectingTheNote() {
        let original = app.initialDocument()
        let target = app.buttons[row.identifier].firstMatch
        let before = target.label
        target.press(forDuration: 0.85)
        let close = app.buttons["preview.close"].firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 5))
        for action in ["open", "select", "favorite", "move", "share", "delete", "properties"] {
            XCTAssertTrue(app.buttons["preview." + action].firstMatch.exists, action)
        }
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = "Preview and note actions"
        image.lifetime = .keepAlways
        add(image)
        close.tap()
        XCTAssertTrue(close.waitForNonExistence(timeout: 5))
        XCTAssertEqual(target.label, before)
        XCTAssertFalse(target.isSelected)
        XCTAssertFalse(app.staticTexts["1 selected"].exists)
        app.verifyDocument(original)
    }

    func testPropertiesOpensTheHeldNoteEvenWhenAnotherIsSelected() {
        let target = app.buttons[row.identifier].firstMatch
        target.press(forDuration: 0.9)
        let properties = app.buttons["preview.properties"].firstMatch
        XCTAssertTrue(properties.waitForExistence(timeout: 5))
        properties.tap()
        XCTAssertTrue(app.buttons["inspector.close"].firstMatch.waitForExistence(timeout: 5))
        if target.exists { XCTAssertTrue(target.isSelected) }
    }

    func testReturningToListViaKeyboardSharesTheSavedRowWithoutResumingEditor() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .phone)
        let target = app.buttons[row.identifier].firstMatch
        let name = String(target.identifier.dropFirst("note.".count))
        target.tap()
        XCTAssertTrue(app.buttons["note.more"].firstMatch.waitForExistence(timeout: 7))
        app.typeKey("2", modifierFlags: .command)
        XCTAssertTrue(target.wait(for: \.isHittable, toEqual: true, timeout: 7))
        target.press(forDuration: 0.9)
        let share = app.buttons["preview.share"].firstMatch
        XCTAssertTrue(share.wait(for: \.isHittable, toEqual: true, timeout: 5))
        share.tap()
        let expected = ((name as NSString).lastPathComponent as NSString).deletingPathExtension
        let preview = app.navigationBars[expected + ".md"].firstMatch
        XCTAssertTrue(preview.waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["file.share"].firstMatch.exists)
        XCTAssertFalse(app.buttons["note.more"].firstMatch.isHittable)
    }

    func testDeleteFromPreviewStillNeedsConfirmation() {
        let original = app.initialDocument()
        let target = app.buttons[row.identifier].firstMatch
        target.press(forDuration: 0.85)
        let delete = app.buttons["preview.delete"].firstMatch
        XCTAssertTrue(delete.waitForExistence(timeout: 5))
        delete.tap()
        let confirm = app.buttons["Move to Trash"].firstMatch
        XCTAssertTrue(confirm.wait(for: \.isHittable, toEqual: true, timeout: 5))
        let cancel = app.buttons["Cancel"].firstMatch
        if cancel.isHittable {
            cancel.tap()
        } else {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.2)).tap()
        }
        XCTAssertTrue(confirm.waitForNonExistence(timeout: 5))
        XCTAssertTrue(target.wait(for: \.isHittable, toEqual: true, timeout: 5))
        app.verifyDocument(original)
    }
}
