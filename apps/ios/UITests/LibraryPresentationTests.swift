import XCTest

@MainActor
final class LibraryPresentationTests: XCTestCase {
    private let app = XCUIApplication()
    private var search: XCUIElement { app.buttons["library.search"].firstMatch }
    private var compose: XCUIElement { app.buttons["library.compose"].firstMatch }

    private func launch(size: String? = nil) {
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        if let size { app.launchArguments += ["-UIPreferredContentSizeCategoryName", size] }
        app.launch()
        XCTAssertTrue(search.waitForExistence(timeout: 20))
    }

    func testBottomSearchSharesTheListWidthWithCompose() {
        launch()
        let bounds = app.collectionViews.containing(.button, identifier: firstRow.identifier).firstMatch
        capture("Inbox at rest")
        XCTAssertTrue(search.isHittable && compose.isHittable)
        XCTAssertGreaterThanOrEqual(search.frame.height, 44)
        XCTAssertGreaterThanOrEqual(compose.frame.height, 44)
        XCTAssertEqual(search.frame.midY, compose.frame.midY, accuracy: 3)
        XCTAssertGreaterThan(search.frame.width, bounds.frame.width * 0.5)
        XCTAssertFalse(search.frame.intersects(compose.frame))
        search.tap()
        XCTAssertTrue(app.searchFields["Search notes"].firstMatch.waitForExistence(timeout: 6))
        capture("Quick Open")
        if UIDevice.current.userInterfaceIdiom == .phone {
            let cancel = app.buttons["Cancel"].firstMatch
            XCTAssertTrue(cancel.wait(for: \.isHittable, toEqual: true, timeout: 5))
            cancel.tap()
            XCTAssertTrue(search.wait(for: \.isHittable, toEqual: true, timeout: 5))
        }
    }

    func testQuickOpenAcceptsTypingAfterOpenAndReopen() {
        continueAfterFailure = false
        launch()
        let field = app.searchFields["Search notes"].firstMatch
        for word in ["first", "second"] {
            search.tap()
            XCTAssertTrue(field.waitForExistence(timeout: 5))
            // Deliver to the current responder without tapping the new field.
            app.typeText(word)
            XCTAssertEqual(field.value as? String, word)
            capture("Quick Open typing " + word)
            let cancel = app.buttons["Cancel"].firstMatch
            XCTAssertTrue(cancel.wait(for: \.isHittable, toEqual: true, timeout: 5))
            cancel.tap()
            XCTAssertTrue(field.waitForNonExistence(timeout: 5))
            XCTAssertTrue(search.wait(for: \.isHittable, toEqual: true, timeout: 5))
        }
        let list = app.navigationBars.containing(.button, identifier: "library.more").firstMatch
        XCTAssertTrue(list.buttons["library.more"].firstMatch.isHittable)
        XCTAssertFalse(list.buttons["sync.status"].exists)
        XCTAssertFalse(list.buttons["sidebar.sync"].exists)
        capture("List after Quick Open")
    }

    func testCollectionFilterCanBeClearedWithoutLeavingTheList() {
        launch()
        checkFilter(query: "NoMatch" + UUID().uuidString.prefix(8), caption: "Standard")
    }

    func testFilterRemainsUsableAtLargestTextSize() {
        continueAfterFailure = false
        let previous = XCUIDevice.shared.orientation
        defer { XCUIDevice.shared.orientation = previous }
        XCUIDevice.shared.orientation = .portrait
        launch(size: "UICTContentSizeCategoryAccessibilityXXXL")
        capture("Largest Inbox")
        checkFilter(query: "zzz", caption: "Largest")
    }

    func testTapNearTopOfFilterRestoresKeyboard() {
        continueAfterFailure = false
        launch()
        let field = openFilter()
        field.tap()
        field.typeText("work")
        let keyboard = app.keyboards.firstMatch
        XCTAssertTrue(keyboard.waitForExistence(timeout: 5))
        field.typeText("\n")
        XCTAssertTrue(keyboard.waitForNonExistence(timeout: 5))
        capture("Filter after Return")
        let center = field.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        center.withOffset(CGVector(dx: 0, dy: -19)).tap()
        XCTAssertEqual(field.value as? String, "work")
        // Type through the app so XCTest cannot refocus the field for us.
        app.typeText("shop")
        XCTAssertEqual(field.value as? String, "workshop")
        XCTAssertTrue(keyboard.waitForExistence(timeout: 5))
        capture("Filter after tapping the top padding")
        app.buttons["library.clearFilter"].firstMatch.tap()
        XCTAssertTrue(search.waitForExistence(timeout: 5))
    }

    private func openFilter() -> XCUIElement {
        app.buttons["library.more"].firstMatch.tap()
        let filter = app.buttons["library.filter"].firstMatch
        XCTAssertTrue(filter.waitForExistence(timeout: 5))
        filter.tap()
        let field = app.textFields["library.filterField"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        return field
    }

    private func checkFilter(query: String, caption: String) {
        continueAfterFailure = false
        let row = firstRow.identifier
        let field = openFilter()
        let cancel = app.buttons["library.clearFilter"].firstMatch
        XCTAssertTrue(cancel.waitForExistence(timeout: 5))
        capture(caption + " list filter")
        checkFilterControls(field, cancel: cancel)
        field.tap()
        field.typeText(query)
        XCTAssertTrue(app.buttons[row].firstMatch.waitForNonExistence(timeout: 5))
        capture(caption + " filtered results")
        cancel.tap()
        XCTAssertTrue(app.buttons[row].firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(search.isHittable && compose.isHittable)
    }

    private func checkFilterControls(_ field: XCUIElement, cancel: XCUIElement) {
        let controls = XCTAttachment(string: field.debugDescription + "\n" + cancel.debugDescription)
        controls.lifetime = .keepAlways
        add(controls)
        XCTAssertLessThanOrEqual(cancel.frame.height, max(54, field.frame.height) + 1)
        XCTAssertEqual(cancel.frame.midY, field.frame.midY, accuracy: 2)
        XCTAssertGreaterThanOrEqual(field.frame.width, 100)
        XCTAssertGreaterThanOrEqual(cancel.frame.width, 44)
        XCTAssertGreaterThanOrEqual(cancel.frame.height, 44)
        XCTAssertFalse(field.frame.intersects(cancel.frame))
        XCTAssertEqual(cancel.label, "Cancel")
        XCTAssertTrue(cancel.isHittable && field.isHittable)
    }

    func testTypingHistoryMirrorsTheCurrentNote() {
        launch()
        let row = firstRow
        guard row.wait(for: \.isHittable, toEqual: true, timeout: 8) else { return XCTFail("No active row") }
        row.tap()
        let field = app.textViews["note-text"].firstMatch
        guard field.wait(for: \.isHittable, toEqual: true, timeout: 8) else { return XCTFail("No editor") }
        field.coordinate(withNormalizedOffset: CGVector(dx: 0.4, dy: 0.14)).tap()
        let undo = app.buttons["note.undo"].firstMatch
        let redo = app.buttons["note.redo"].firstMatch
        XCTAssertTrue(undo.waitForExistence(timeout: 5))
        let original = field.value as? String
        capture("Before typing")
        XCTAssertFalse(undo.isEnabled)
        XCTAssertFalse(redo.isEnabled)
        field.typeText("z")
        XCTAssertTrue(undo.wait(for: \.isEnabled, toEqual: true, timeout: 4))
        XCTAssertFalse(redo.isEnabled)
        capture("Ready to undo")
        undo.tap()
        XCTAssertTrue(redo.wait(for: \.isEnabled, toEqual: true, timeout: 4))
        XCTAssertEqual(field.value as? String, original)
        capture("Ready to redo")
        redo.tap()
        XCTAssertTrue(redo.wait(for: \.isEnabled, toEqual: false, timeout: 4))
        XCTAssertNotEqual(field.value as? String, original)
        undo.tap()
        XCTAssertEqual(field.value as? String, original)
    }

    func testRenameAndPropertiesRemainAvailableWithoutANavigationBarFilename() {
        launch()
        let row = firstRow
        guard row.waitForExistence(timeout: 8) else { return XCTFail("No notes visible") }
        row.tap()
        let file = app.buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(file.waitForExistence(timeout: 8))
        capture("Note before editing")
        XCTAssertFalse(app.navigationBars.buttons["editor-filename-action"].firstMatch.exists)
        XCTAssertTrue(file.isHittable)
        file.tap()
        let cancel = app.buttons["editor-filename-cancel"].firstMatch
        XCTAssertTrue(cancel.waitForExistence(timeout: 5))
        capture("Rename")
        cancel.tap()
        app.buttons["note.properties"].firstMatch.tap()
        let close = app.buttons["inspector.close"].firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 6))
        capture("Properties")
        close.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.wait(for: \.isHittable, toEqual: true, timeout: 6))
        editor.coordinate(withNormalizedOffset: CGVector(dx: 0.4, dy: 0.14)).tap()
        let done = app.buttons["note.done"].firstMatch
        XCTAssertTrue(done.waitForExistence(timeout: 5))
        capture("Typing controls")
        done.tap()
    }

    private var firstRow: XCUIElement {
        let predicate = NSPredicate(format: "identifier BEGINSWITH 'note.' AND identifier ENDSWITH[c] '.md'")
        return app.buttons.matching(predicate).firstMatch
    }

    private func capture(_ name: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }
}
