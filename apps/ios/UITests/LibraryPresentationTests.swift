import XCTest

@MainActor
final class LibraryPresentationTests: XCTestCase {
    private let app = XCUIApplication()
    private var search: XCUIElement { app.buttons["library.search"].firstMatch }
    private var compose: XCUIElement { app.buttons["library.compose"].firstMatch }

    override func setUpWithError() throws {
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(search.waitForExistence(timeout: 20))
    }

    func testBottomSearchSharesTheListWidthWithCompose() {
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
    }

    func testCollectionFilterCanBeClearedWithoutLeavingTheList() {
        let row = firstRow.identifier
        app.buttons["library.more"].firstMatch.tap()
        let filter = app.buttons["library.filter"].firstMatch
        guard filter.waitForExistence(timeout: 4) else { return XCTFail("List filter missing") }
        filter.tap()
        let field = app.textFields["library.filterField"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        field.tap()
        field.typeText("NoMatch" + UUID().uuidString.prefix(8))
        XCTAssertTrue(app.buttons[row].firstMatch.waitForNonExistence(timeout: 5))
        capture("Filter within collection")
        app.buttons["library.clearFilter"].firstMatch.tap()
        XCTAssertTrue(app.buttons[row].firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(search.isHittable && compose.isHittable)
    }

    func testTypingHistoryMirrorsTheCurrentNote() {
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
