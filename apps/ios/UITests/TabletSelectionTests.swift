import XCTest

@MainActor
final class TabletSelectionTests: XCTestCase {
    let app = XCUIApplication()
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var filename: XCUIElement { app.buttons["editor-filename-action"].firstMatch }

    override func setUpWithError() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad)
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    }

    func testCreateFromArchiveRevealsTheNoteAndCanGoBack() {
        launch()
        if !app.buttons["sidebar.Archive"].firstMatch.isHittable { tap("tablet.toggleSidebar") }
        tap("sidebar.Archive")
        XCTAssertTrue(app.navigationBars["Archive"].firstMatch.waitForExistence(timeout: 7))
        let file = write("Tide")
        capture("New note beside its collection")
        XCTAssertTrue(app.navigationBars["Inbox"].firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(row(file).waitForExistence(timeout: 5))
        XCTAssertTrue(row(file).isHittable)
        let back = app.buttons["Go Back"].firstMatch
        if back.exists && back.isHittable {
            back.tap()
        } else {
            tap("note.more")
            action("Navigation")
            action("Go Back")
        }
        XCTAssertTrue(app.navigationBars["Archive"].firstMatch.waitForExistence(timeout: 6))
        XCTAssertFalse(row(file).exists)
        capture("Back to Archive")
    }

    func testOrganizeOpensFirstRemainingNoteInInbox() {
        launch()
        let next = write("Lagoon")
        let current = write("Reef")
        organize(current)
        assertAdvanced(from: current, to: next)
    }

    func testCreatingBelowFirstPageInTitleOrderRevealsTheNewRow() {
        launch()
        tap("library.more")
        action("Title")
        let file = write("Zephyr")
        capture("New note in title order")
        XCTAssertTrue(row(file).waitForExistence(timeout: 7))
        XCTAssertTrue(row(file).isHittable)
        XCTAssertEqual(filename.label, file)
    }

    func testOrganizingAnotherRowKeepsTheActiveEditor() {
        launch()
        let current = write("Vine")
        let middle = write("Birch")
        let other = write("Moss")
        row(current).tap()
        let expected = NSPredicate(format: "label == %@", current)
        let opened = XCTNSPredicateExpectation(predicate: expected, object: filename)
        XCTAssertEqual(XCTWaiter.wait(for: [opened], timeout: 6), .completed)
        organize(other, active: current)
        XCTAssertTrue(row(middle).exists)
        XCTAssertTrue(row(other).waitForNonExistence(timeout: 7))
        XCTAssertEqual(filename.label, current)
        capture("Organized a different row")
    }

    func testFailedOrganizeRetainsEditorUntilSuccessfulRetry() {
        app.launchEnvironment["TOLARIA_FAIL_FIRST_FLAG_WRITE"] = "1"
        launch()
        let next = write("Fog")
        let current = write("Rain")
        organize(current)
        let retry = app.alerts.buttons["Retry"].firstMatch
        XCTAssertTrue(retry.waitForExistence(timeout: 6))
        capture("Failed organize retains note")
        XCTAssertEqual(filename.label, current)
        XCTAssertTrue(row(current).exists)
        retry.tap()
        assertAdvanced(from: current, to: next)
    }

    private func launch() {
        app.launch()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 20))
        XCTAssertTrue(app.navigationBars["Inbox"].firstMatch.waitForExistence(timeout: 5))
    }

    private func write(_ prefix: String) -> String {
        tap("library.compose")
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        let title = prefix + " " + UUID().uuidString.prefix(6)
        editor.typeText(title)
        tap("note.done")
        XCTAssertTrue(filename.waitForExistence(timeout: 6))
        XCTAssertTrue((editor.value as? String)?.contains(title) == true)
        return filename.label
    }

    private func row(_ file: String) -> XCUIElement {
        app.buttons["note." + file].firstMatch
    }

    private func organize(_ file: String, active: String? = nil) {
        XCTAssertTrue(row(file).waitForExistence(timeout: 6))
        XCTAssertEqual(filename.label, active ?? file)
        capture("Inbox before organizing")
        row(file).swipeLeft(velocity: .fast)
        let action = app.buttons["Mark as Organized"].firstMatch
        if action.exists && action.isHittable { action.tap() }
    }

    private func assertAdvanced(from file: String, to next: String) {
        XCTAssertTrue(row(file).waitForNonExistence(timeout: 7))
        capture("Inbox after organizing")
        let predicate = NSPredicate(format: "label == %@", next)
        let opened = XCTNSPredicateExpectation(predicate: predicate, object: filename)
        XCTAssertEqual(XCTWaiter.wait(for: [opened], timeout: 5), .completed, filename.label)
        XCTAssertTrue(row(next).isHittable)
    }

    private func tap(_ id: String) {
        let control = app.buttons[id].firstMatch
        XCTAssertTrue(control.waitForExistence(timeout: 10), id)
        control.tap()
    }

    private func action(_ label: String) {
        let predicate = NSPredicate(format: "label == %@", label)
        let target = app.descendants(matching: .any).matching(predicate).firstMatch
        XCTAssertTrue(target.waitForExistence(timeout: 6), label)
        target.tap()
    }

    private func capture(_ name: String) {
        let image = XCTAttachment(screenshot: app.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }
}
