import XCTest

@MainActor
final class TabletNoteComparisonTests: XCTestCase {
    private let app = XCUIApplication()
    private var input: XCUIElement { app.textViews["note-text"].firstMatch }

    override func setUpWithError() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad)
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_WELCOME_TOUR"] = "0"
    }

    func testRetryReopensComparisonAndKeepsTheReferenceThroughAutomaticNaming() {
        app.launchEnvironment["TOLARIA_FAIL_FIRST_COMPARISON_READ"] = "1"
        app.launch()
        let suffix = UUID().uuidString.prefix(6).lowercased()
        let target = "Original " + suffix
        let first = "Retry " + suffix
        prepareComparison(target, reference: first)
        choose(target)
        let retry = app.alerts.buttons["Retry"].firstMatch
        XCTAssertTrue(retry.waitForExistence(timeout: 8))
        retry.tap()
        waitForText(target)
        let reference = app.descendants(matching: .any)["comparison.reference"].firstMatch
        XCTAssertTrue(reference.waitForExistence(timeout: 5))
        XCTAssertTrue(reference.label.contains(first))
        XCTAssertFalse(reference.waitForNonExistence(timeout: 4))
        tap("comparison.close")
        waitForText(first)
        let filename = app.buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(filename.wait(for: \.label, toEqual: "retry-" + suffix + ".md", timeout: 10))
    }

    func testCompareSearchSwitchAndCloseKeepOneEditorAndPersistChanges() {
        app.launch()
        let suffix = String(UUID().uuidString.prefix(6))
        let other = "Second " + suffix
        let third = "Third " + suffix
        let first = "Reference " + suffix
        compose(third)
        prepareComparison(other, reference: first)
        pick(other)
        let reference = app.descendants(matching: .any)["comparison.reference"].firstMatch
        XCTAssertTrue(reference.waitForExistence(timeout: 8))
        XCTAssertTrue(reference.label.contains(first))
        XCTAssertEqual(app.textViews.matching(identifier: "note-text").count, 1)
        waitForText(other)
        let capture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        capture.name = "Reference and editable note"
        capture.lifetime = .keepAlways
        add(capture)
        input.tap()
        input.typeText("\nChecked")
        tap("note.done")
        tap("comparison.switch")
        pick(third)
        waitForText(third)
        tap("comparison.switch")
        pick(other)
        waitForText("Checked")
        tap("comparison.close")
        XCTAssertTrue(reference.waitForNonExistence(timeout: 6))
        waitForText(first)
        XCTAssertFalse((input.value as? String)?.contains("Checked") == true)
    }

    func testFilingTheReferenceFromTheListDoesNotResurfaceOldContents() {
        app.launch()
        let suffix = UUID().uuidString.prefix(6).lowercased()
        let target = "Editing " + suffix
        let first = "Filing " + suffix
        prepareComparison(target, reference: first)
        pick(target)
        waitForText(target)
        app.typeKey("2", modifierFlags: .command)
        let source = app.buttons.matching(NSPredicate(
            format: "identifier BEGINSWITH 'note.' AND label CONTAINS %@", first
        )).firstMatch
        XCTAssertTrue(source.wait(for: \.isHittable, toEqual: true, timeout: 6))
        app.fileInboxNote(source)
        XCTAssertTrue(source.waitForNonExistence(timeout: 7))
        app.typeKey("1", modifierFlags: .command)
        waitForText(target)
        XCTAssertTrue(app.buttons["comparison.switch"].firstMatch.waitForNonExistence(timeout: 6))
        XCTAssertFalse(app.descendants(matching: .any)["comparison.reference"].firstMatch.exists)
    }

    func testFailedReferenceReadOnSwitchHidesStaleContentsAndKeepsLiveNote() {
        app.launchEnvironment["TOLARIA_FAIL_REFERENCE_RECHECK"] = "1"
        app.launch()
        let suffix = UUID().uuidString.prefix(6).lowercased()
        let target = "Current " + suffix
        let third = "Another " + suffix
        compose(third)
        prepareComparison(target, reference: "Outdated " + suffix)
        pick(target)
        waitForText(target)
        let reference = app.descendants(matching: .any)["comparison.reference"].firstMatch
        XCTAssertTrue(reference.waitForExistence(timeout: 5))
        tap("comparison.switch")
        choose(third)
        let done = app.alerts.buttons["Done"].firstMatch
        XCTAssertTrue(done.waitForExistence(timeout: 7))
        done.tap()
        XCTAssertTrue(reference.waitForNonExistence(timeout: 5))
        XCTAssertFalse(app.buttons["comparison.switch"].firstMatch.exists)
        waitForText(target)
    }

    /// Exercise switching on existing notes independently of the keyboard and automatic naming.
    func testCompareExistingStudioNotes() throws {
        app.launch()
        let source = app.buttons["note.Work/Launch meeting.md"].firstMatch
        try XCTSkipUnless(source.waitForExistence(timeout: 14), "Requires the disposable studio Inbox")
        source.tap()
        waitForText("Launch meeting")
        tap("note.more")
        menuItem("Navigation")
        menuItem("Compare with…")
        pick("Dolomites in July")
        waitForText("Dolomites in July")
        let reference = app.descendants(matching: .any)["comparison.reference"].firstMatch
        XCTAssertTrue(reference.waitForExistence(timeout: 5))
        XCTAssertTrue(reference.label.contains("Launch meeting"))
        let capture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        capture.name = "Studio comparison"
        capture.lifetime = .keepAlways
        add(capture)
        tap("comparison.switch")
        pick("The craft of editing")
        waitForText("The craft of editing")
        tap("comparison.close")
        XCTAssertTrue(reference.waitForNonExistence(timeout: 6))
        waitForText("Launch meeting")
    }

    private func menuItem(_ label: String) {
        let predicate = NSPredicate(format: "label == %@", label)
        let target = app.descendants(matching: .any).matching(predicate).firstMatch
        XCTAssertTrue(target.waitForExistence(timeout: 6), label)
        target.tap()
    }

    private func prepareComparison(_ target: String, reference: String) {
        compose(target)
        compose(reference)
        tap("note.more")
        menuItem("Navigation")
        menuItem("Compare with…")
    }

    private func compose(_ title: String) {
        tap("library.compose")
        XCTAssertTrue(app.buttons["note.done"].firstMatch.wait(for: \.isHittable, toEqual: true, timeout: 8))
        input.typeText(title)
        tap("note.done")
        waitForText(title)
    }

    private func waitForText(_ text: String) {
        let visible = NSPredicate(format: "value CONTAINS %@", text)
        let expectation = XCTNSPredicateExpectation(predicate: visible, object: input)
        XCTAssertEqual(XCTWaiter.wait(for: [expectation], timeout: 7), .completed, text)
    }

    private func pick(_ query: String) {
        choose(query)
        XCTAssertTrue(app.buttons["comparison.switch"].firstMatch.waitForExistence(timeout: 8))
    }

    private func choose(_ query: String) {
        let search = app.searchFields["Search notes"].firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 7))
        search.tap()
        search.typeText(query)
        let choice = app.buttons.matching(NSPredicate(
            format: "identifier BEGINSWITH 'comparison.choice.' AND label CONTAINS %@", query
        )).firstMatch
        XCTAssertTrue(choice.wait(for: \.isHittable, toEqual: true, timeout: 5))
        choice.tap()
        XCTAssertTrue(search.waitForNonExistence(timeout: 6))
    }

    private func tap(_ id: String) {
        let button = app.buttons[id].firstMatch
        XCTAssertTrue(button.wait(for: \.isHittable, toEqual: true, timeout: 15), id)
        button.tap()
    }
}
