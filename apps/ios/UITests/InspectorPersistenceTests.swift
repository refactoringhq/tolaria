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
