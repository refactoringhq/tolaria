import XCTest

@MainActor
final class ReadCancellationTests: XCTestCase {
    let app = XCUIApplication()

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_READ_DELAY_MS"] = "3500"
    }

    func testCancelAReadKeepsTheListVisibleAndCanReopen() throws {
        app.launch()
        let row = try firstNote()
        row.tap()
        let cancel = app.buttons["note.read.cancel"].firstMatch
        XCTAssertTrue(cancel.waitForExistence(timeout: 5))
        capture("Loading with cancellation")
        cancel.tap()
        XCTAssertTrue(cancel.waitForNonExistence(timeout: 2))
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertFalse(editor.waitForExistence(timeout: 4))
        XCTAssertTrue(row.isHittable)
        capture("Stayed on list")
        row.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        XCTAssertFalse(cancel.exists)
        capture("Reopened after cancellation")
    }

    func testNewNoteSupersedesAPendingRead() throws {
        app.launchEnvironment["TOLARIA_READ_DELAY_MS"] = "15000"
        app.launch()
        try firstNote().tap()
        let cancel = app.buttons["note.read.cancel"].firstMatch
        XCTAssertTrue(cancel.waitForExistence(timeout: 5))
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.isHittable)
        capture("New note while opening")
        compose.tap()
        let editor = app.textViews["note-text"].firstMatch
        let opened = editor.waitForExistence(timeout: 4)
        capture("After one compose tap")
        XCTAssertTrue(opened)
        XCTAssertFalse(cancel.exists)
        let initial = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(initial.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ||
                      initial.trimmingCharacters(in: .whitespacesAndNewlines) == "#")
        editor.typeText("Fresh idea\n\nKeep this new note")
        app.buttons["note.done"].firstMatch.tap()
        XCTAssertTrue((editor.value as? String)?.contains("Keep this new note") == true)
        XCTAssertFalse(app.alerts.firstMatch.exists)
        capture("New note ready")
        verifySavedNote()
    }

    private func verifySavedNote() {
        app.terminate()
        app.launchEnvironment["TOLARIA_READ_DELAY_MS"] = nil
        app.launch()
        let rows = app.buttons.matching(NSPredicate(
            format: "identifier BEGINSWITH 'note.' AND label CONTAINS 'Fresh idea'"
        ))
        XCTAssertTrue(rows.firstMatch.wait(for: \.isHittable, toEqual: true, timeout: 20))
        XCTAssertEqual(rows.count, 1)
        rows.firstMatch.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        XCTAssertTrue((editor.value as? String)?.contains("Fresh idea\n\nKeep this new note") == true)
        capture("Reopened new note")
    }

    func testBackDuringReadStaysOnSidebar() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .phone)
        app.launch()
        try firstNote().tap()
        XCTAssertTrue(app.buttons["note.read.cancel"].firstMatch.waitForExistence(timeout: 5))
        app.navigationBars.buttons.element(boundBy: 0).tap()
        let inbox = app.buttons["sidebar.Inbox"].firstMatch
        XCTAssertTrue(inbox.waitForExistence(timeout: 3))
        XCTAssertFalse(app.textViews["note-text"].firstMatch.waitForExistence(timeout: 4))
        XCTAssertTrue(inbox.isHittable)
        capture("Sidebar after leaving during read")
    }

    func testAnotherSelectionTakesPrecedenceOverThePendingRead() throws {
        app.launch()
        let first = try firstNote()
        let notes = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'note.'"))
        let current = first.identifier
        let other = try XCTUnwrap(notes.allElementsBoundByIndex.first { $0.isHittable && $0.identifier != current })
        let path = String(other.identifier.dropFirst("note.".count))
        first.tap()
        XCTAssertTrue(app.buttons["note.read.cancel"].firstMatch.waitForExistence(timeout: 3))
        app.buttons["note." + path].firstMatch.tap()
        let title = app.buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(title.waitForExistence(timeout: 8))
        XCTAssertEqual(title.label, (path as NSString).lastPathComponent)
        capture("Latest note won")
    }

    func testOpeningSearchDuringReadDoesNotPopTheSearchSheet() throws {
        app.launch()
        try firstNote().tap()
        XCTAssertTrue(app.buttons["note.read.cancel"].firstMatch.waitForExistence(timeout: 3))
        app.buttons["library.search"].firstMatch.tap()
        XCTAssertFalse(app.textViews["note-text"].firstMatch.waitForExistence(timeout: 4))
        let field = app.searchFields["Search notes"].firstMatch
        capture("Search stayed open")
        XCTAssertTrue(field.isHittable)
    }

    func testReadTimeoutCanRetryAndCancel() throws {
        app.launchEnvironment["TOLARIA_READ_DELAY_MS"] = "15000"
        app.launch()
        try firstNote().tap()
        let retry = app.alerts.buttons["Retry"].firstMatch
        XCTAssertTrue(retry.waitForExistence(timeout: 15))
        capture("Read timed out")
        retry.tap()
        let cancel = app.buttons["note.read.cancel"].firstMatch
        XCTAssertTrue(cancel.waitForExistence(timeout: 4))
        cancel.tap()
        XCTAssertTrue(cancel.waitForNonExistence(timeout: 3))
        XCTAssertFalse(app.textViews["note-text"].exists)
        XCTAssertTrue(app.buttons["library.compose"].firstMatch.isHittable)
        capture("Cancelled the retry")
    }

    private func firstNote() throws -> XCUIElement {
        XCTAssertTrue(app.buttons["library.compose"].firstMatch.waitForExistence(timeout: 20))
        let filter = NSPredicate(format: "identifier BEGINSWITH 'note.'")
        let rows = app.buttons.matching(filter)
        XCTAssertTrue(rows.firstMatch.waitForExistence(timeout: 5))
        return try XCTUnwrap(rows.allElementsBoundByIndex.first { $0.isHittable })
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
