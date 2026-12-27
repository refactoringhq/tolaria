import XCTest

/// Run in a disposable Personal vault. Work/Brief.md has two Types (Meeting and Book),
/// topic: Workshop and published: "true". Work/Details.md is its field removal copy.
/// Meeting declares has: Project. Project supplies
/// a Planned status and an Outcome heading. The harness also compares both files on disk.
@MainActor
final class InspectorPersistenceTests: XCTestCase {
    let app = XCUIApplication()
    private var phone: Bool { UIDevice.current.userInterfaceIdiom == .phone }
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var filename = "Brief"
    private var source: XCUIElement { button("note.Work/" + filename + ".md") }
    private var target: String { "inspector.relationship.open.Work/harbor-light.md" }

    override func setUpWithError() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_INSPECTOR_FIXTURE"] == "1")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    }

    func testChangePrimaryTypeAndUndoAfterRestart() {
        reopen()
        checkType("Meeting")
        tap("inspector.type")
        capture("Type options")
        tap("inspector.type.Project")
        checkType("Project")
        reopen()
        checkType("Project")
        XCTAssertTrue(button("inspector.edit.published").exists)
        capture("Reopened project")
        undo()
        checkType("Meeting")
        capture("Restored meeting")
    }

    func testCancelThenRemoveOneField() {
        filename = "Details"
        reopen()
        tap("inspector.edit.topic")
        capture("Topic editor")
        tap("Cancel")
        reopen()
        tap("inspector.edit.topic")
        let value = app.textFields["inspector.value"].firstMatch
        XCTAssertEqual(value.value as? String, "Workshop")
        tap("Delete property")
        XCTAssertTrue(button("Remove").waitForExistence(timeout: 4))
        capture("Confirm field removal")
        tap("Remove")
        XCTAssertTrue(button("inspector.edit.published").waitForExistence(timeout: 5))
        XCTAssertFalse(button("inspector.edit.topic").exists)
        tap("inspector.close")
        XCTAssertTrue(editor.wait(for: \.isHittable, toEqual: true, timeout: 5))
        reopen()
        XCTAssertTrue(button("inspector.edit.published").exists)
        XCTAssertFalse(button("inspector.edit.topic").exists)
        capture("Only topic removed")
    }

    func testChangeDisplayAndReturnToAutomatic() {
        reopen()
        let toggle = app.switches["published"].firstMatch
        XCTAssertFalse(toggle.exists)
        chooseDisplay("Boolean")
        reopen()
        XCTAssertTrue(toggle.waitForExistence(timeout: 5))
        XCTAssertEqual(toggle.value as? String, "1")
        capture("Reopened as switch")
        chooseDisplay("Automatic")
        reopen()
        XCTAssertFalse(toggle.exists)
        tap("inspector.edit.published")
        XCTAssertEqual(app.textFields["inspector.value"].firstMatch.value as? String, "true")
        capture("Reopened as text")
    }

    func testCreateTypedTargetAndUndoAfterRestart() {
        reopen()
        tap("inspector.suggest.has")
        let query = app.textFields["inspector.relationship.target"].firstMatch
        XCTAssertTrue(query.waitForExistence(timeout: 5))
        query.tap()
        query.typeText("Harbor Light")
        capture("Create target")
        tap("inspector.relationship.create")
        // The text view updates before the split view finishes dismissing the relationship form.
        XCTAssertTrue(query.waitForNonExistence(timeout: 8))
        checkTarget()
        capture("Project template")
        inspect()
        checkType("Project")
        XCTAssertTrue(button("inspector.edit.status").exists)
        reopen()
        XCTAssertTrue(button(target).waitForExistence(timeout: 5))
        capture("Reopened relationship")
        tap(target)
        checkTarget()
        undo()
        XCTAssertFalse(button(target).exists)
        XCTAssertTrue(button("inspector.suggest.has").exists)
        capture("Creation undone")
    }

    // The host adds Work/harbor-light.md after the vault opens and checks both
    // files when the alert appears. Only a separate tap may add the link.
    func testLateTargetCollisionOffersTheExistingNote() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_INSPECTOR_COLLISION"] == "1")
        attemptCreation(message: "An item with this name already exists.")
        let existing = "inspector.target.Work/harbor-light.md"
        XCTAssertTrue(button(existing).waitForExistence(timeout: 5))
        XCTAssertFalse(button("inspector.relationship.create").exists)
        capture("Available existing target")
        tap(existing)
        XCTAssertTrue(button(target).waitForExistence(timeout: 6))
        tap("inspector.close")
        XCTAssertTrue(editor.wait(for: \.isHittable, toEqual: true, timeout: 5))
        reopen()
        tap(target)
        waitForBody("Made in another window.")
        capture("Reopened external target")
    }

    // The host also appends a paragraph to Brief while the form is open.
    func testCollisionWithChangedSourceRequiresReview() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_INSPECTOR_COLLISION"] == "source")
        let warning = "Files or folders have changed. Check for recent edits or a name conflict before trying again."
        attemptCreation(message: warning)
        XCTAssertFalse(button("inspector.target.Work/harbor-light.md").exists)
        restart()
        source.tap()
        waitForBody("Changed in another window.")
        inspect()
        XCTAssertTrue(button("inspector.suggest.has").waitForExistence(timeout: 6))
        XCTAssertFalse(button(target).exists)
        capture("New source preserved")
    }

    // Brief contains [[Harbor Light#Plan|Our goal]]. The occupied filename
    // belongs to a note with a different heading. Only an explicit edit may link it.
    func testUnresolvedRelationshipReviewsTheOccupiedPathBeforeReplacing() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_INSPECTOR_COLLISION"] == "unresolved")
        let review = "inspector.relationship.review.Work/harbor-light.md"
        let existing = "inspector.target.Work/harbor-light.md"
        reopen()
        XCTAssertTrue(button(review).waitForExistence(timeout: 5))
        capture("Unresolved relationship")
        tap(review)
        XCTAssertTrue(button(existing).waitForExistence(timeout: 5))
        capture("Choose replacement")
        reopen()
        XCTAssertFalse(button(target).exists)
        tap(review)
        tap(existing)
        XCTAssertTrue(button(target).waitForExistence(timeout: 6))
        reopen()
        XCTAssertTrue(button(target).waitForExistence(timeout: 6))
        XCTAssertTrue(button(target).label.contains("Our goal"))
        capture("Reopened label")
        tap(target)
        waitForBody("Made in another window.")
    }

    private func attemptCreation(message: String) {
        reopen()
        tap("inspector.suggest.has")
        let query = app.textFields["inspector.relationship.target"].firstMatch
        XCTAssertTrue(query.waitForExistence(timeout: 5))
        query.tap()
        query.typeText("Harbor Light")
        tap("inspector.relationship.create")
        let alert = app.alerts.firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 8))
        capture("Collision message")
        XCTAssertTrue(alert.staticTexts[message].exists)
        alert.buttons["Done"].tap()
        XCTAssertEqual(query.value as? String, "Harbor Light")
    }

    private func checkTarget() {
        let file = button("editor-filename-action")
        XCTAssertTrue(file.wait(for: \.label, toEqual: "harbor-light.md", timeout: 8))
        waitForBody("Outcome")
    }

    private func chooseDisplay(_ name: String) {
        button("inspector.edit.published").press(forDuration: 0.9)
        tap("Display as")
        capture("Display choices " + name)
        tap(name)
        XCTAssertTrue(button("inspector.edit.published").wait(for: \.isHittable, toEqual: true, timeout: 5))
    }

    private func checkType(_ name: String) {
        let condition = NSPredicate(format: "value == %@", name)
        let selected = XCTNSPredicateExpectation(predicate: condition, object: button("inspector.type"))
        XCTAssertEqual(XCTWaiter.wait(for: [selected], timeout: 6), .completed)
    }

    private func restart() {
        if app.state != .notRunning { app.terminate() }
        app.launch()
        XCTAssertTrue(source.waitForExistence(timeout: 18))
    }

    private func reopen() {
        restart()
        source.tap()
        waitForBody("After the break.")
        inspect()
    }

    private func undo() {
        restart()
        tap("library.more")
        tap("Undo")
        XCTAssertTrue(button("library.more").wait(for: \.isEnabled, toEqual: true, timeout: 6))
        reopen()
    }

    private func waitForBody(_ text: String) {
        let condition = NSPredicate(format: "value CONTAINS %@", text)
        let loaded = XCTNSPredicateExpectation(predicate: condition, object: editor)
        XCTAssertEqual(XCTWaiter.wait(for: [loaded], timeout: 8), .completed)
    }

    private func inspect() {
        tap("note.properties")
        XCTAssertTrue(button("inspector.type").waitForExistence(timeout: 6))
        if phone {
            tap("inspector.resize")
            XCTAssertTrue(button("inspector.resize").wait(for: \.label, toEqual: "Collapse properties", timeout: 5))
        }
    }

    private func button(_ name: String) -> XCUIElement { app.buttons[name].firstMatch }

    private func tap(_ name: String) {
        let control = button(name)
        if !control.isHittable {
            XCTAssertTrue(control.wait(for: \.isHittable, toEqual: true, timeout: 7), name)
        }
        control.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}

extension InspectorPersistenceTests {
    // Details belongs to Brief and contains 2,455 words. Link mentions Brief only in its body.
    func testWordCountFollowsInverseRelationship() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_WORDS_FIXTURE"] == "1")
        reopen()
        let details = button("Details")
        XCTAssertTrue(details.waitForExistence(timeout: 8))
        XCTAssertFalse(button("Body link").exists)
        capture("Incoming relationship")
        checkWords("9")
        capture("Brief statistics")
        if !details.isHittable { app.swipeDown(velocity: 650) }
        details.tap()
        waitForBody("The last marker.")
        inspect()
        XCTAssertTrue(button("inspector.relationship.open.Work/Brief.md").waitForExistence(timeout: 6))
        capture("Details relationship")
        checkWords("2,455")
        capture("Details statistics")
    }

    private func checkWords(_ expected: String) {
        let row = app.staticTexts["Words, " + expected].firstMatch
        let form = app.collectionViews.containing(.any, identifier: "inspector.type").firstMatch
        if !row.isHittable { form.swipeUp() }
        XCTAssertTrue(row.wait(for: \.isHittable, toEqual: true, timeout: 5))
    }

    func testPropertyAndDisplayUndoTogether() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_PROPERTY_FIXTURE"] == "1")
        changePublishedToOff()
        let toggle = app.switches["published"].firstMatch
        XCTAssertTrue(toggle.waitForExistence(timeout: 8))
        reopen()
        XCTAssertTrue(toggle.waitForExistence(timeout: 5))
        XCTAssertEqual(toggle.value as? String, "0")
        capture("Saved switch")
        undo()
        capture("One undo")
        verifyOriginalPublished()
    }

    // The host installs an unrecognized display override for published before launch.
    func testUnsupportedDisplayKeepsPropertyDraft() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_PROPERTY_FIXTURE"] == "future")
        changePublishedToOff()
        let alert = app.alerts.firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 8))
        capture("Unsupported setting")
        XCTAssertTrue(alert.staticTexts["Could not save settings. Your previous choices are unchanged."].exists)
        alert.buttons["Done"].tap()
        XCTAssertTrue(button("inspector.save").wait(for: \.isHittable, toEqual: true, timeout: 5))
        XCTAssertEqual(app.switches["Value"].firstMatch.value as? String, "0")
        capture("Draft retained")
        tap("Cancel")
        reopen()
        verifyOriginalPublished()
    }

    private func changePublishedToOff() {
        reopen()
        tap("inspector.edit.published")
        tap("inspector.kind")
        tap("Boolean")
        let value = app.switches["Value"].firstMatch
        XCTAssertTrue(value.waitForExistence(timeout: 5))
        value.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
        XCTAssertEqual(value.value as? String, "0")
        capture("Proposed switch")
        tap("inspector.save")
    }

    private func verifyOriginalPublished() {
        XCTAssertFalse(app.switches["published"].firstMatch.exists)
        tap("inspector.edit.published")
        let value = app.textFields["inspector.value"].firstMatch
        XCTAssertTrue(value.waitForExistence(timeout: 5))
        XCTAssertEqual(value.value as? String, "true")
        capture("Original text")
    }
}
