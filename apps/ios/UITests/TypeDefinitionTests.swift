import XCTest

/// Run only on a disposable vault with Procedure, Project, their instances and persisted Undo.
@MainActor
final class TypeDefinitionTests: XCTestCase {
    let app = XCUIApplication()
    var phone: Bool { UIDevice.current.userInterfaceIdiom == .phone }
    var procedure: XCUIElement { button("sidebar.Procedure") }
    var project: XCUIElement { button("sidebar.Project") }
    var canonical: XCUIElement { app.textFields["type.canonical"].firstMatch }

    override func setUpWithError() throws {
        try super.setUpWithError()
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_TYPE_FIXTURE"] == "1")
    }

    func testReorderTypeSectionsAndUndoAfterRestart() {
        start()
        XCTAssertLessThan(project.frame.midY, procedure.frame.midY)
        capture("Original type order")
        procedure.press(forDuration: 0.8)
        tap("Move section up")
        XCTAssertTrue(button("Move section up").waitForNonExistence(timeout: 7))
        XCTAssertLessThan(procedure.frame.midY, project.frame.midY)
        relaunch()
        sidebar()
        XCTAssertLessThan(procedure.frame.midY, project.frame.midY)
        capture("Moved type after restart")
        procedure.press(forDuration: 0.8)
        XCTAssertTrue(button("Move section down").waitForExistence(timeout: 6))
        let earlier = button("Move section up")
        XCTAssertFalse(earlier.exists && earlier.isEnabled)
        dismissMenu()
        undoFromSidebar()
        XCTAssertLessThan(project.frame.midY, procedure.frame.midY)
        capture("Restored type order")
    }

    func testDeleteDefinitionKeepsInstancesAndUndoRestoresTheType() {
        start()
        confirmDeletion()
        if phone { tap("Cancel") } else { dismissMenu() }
        XCTAssertTrue(procedure.wait(for: \.isHittable, toEqual: true, timeout: 7))
        XCTAssertTrue(procedure.label.contains("Guides"))
        confirmDeletion()
        tap("Delete type")
        XCTAssertTrue(button("Delete type").waitForNonExistence(timeout: 7))
        relaunch()
        sidebar()
        XCTAssertFalse(procedure.label.contains("Guides"))
        capture("Implicit type section")
        procedure.tap()
        tap("note.Check.md")
        tap("note.properties")
        XCTAssertTrue(button("missing-type-warning").waitForExistence(timeout: 7))
        capture("Instance without definition")
        tap("inspector.close")
        relaunch()
        undo()
        XCTAssertTrue(procedure.label.contains("Guides"))
        capture("Restored type definition")
        procedure.tap()
        tap("note.Check.md")
        tap("note.properties")
        XCTAssertTrue(button("inspector.close").waitForExistence(timeout: 6))
        XCTAssertFalse(button("missing-type-warning").exists)
    }

    func testRenameDefinitionPreservesCustomLabelAndInstance() {
        start()
        editProcedure()
        replace(canonical, with: "Project")
        capture("Duplicate type name")
        XCTAssertEqual(canonical.value as? String, "Project")
        XCTAssertTrue(button("type.save").wait(for: \.isEnabled, toEqual: false, timeout: 4))
        replace(canonical, with: "Playbook")
        capture("Rename type")
        XCTAssertEqual(canonical.value as? String, "Playbook")
        save()
        let renamed = button("sidebar.Playbook")
        XCTAssertTrue(renamed.waitForExistence(timeout: 8))
        relaunch()
        sidebar()
        XCTAssertTrue(renamed.label.contains("Guides"))
        XCTAssertFalse(procedure.exists)
        capture("Custom label after rename")
        renamed.tap()
        XCTAssertTrue(button("note.Check.md").waitForExistence(timeout: 7))
        undo()
        XCTAssertTrue(procedure.label.contains("Guides"))
        XCTAssertFalse(renamed.exists)
    }

    func testCreateDefinitionRejectsEquivalentNamesAndExistingFiles() {
        start()
        tap("types.create")
        let name = app.textFields["type.name"].firstMatch
        replace(name, with: " project ")
        XCTAssertFalse(button("Create").isEnabled)
        replace(name, with: "Atlas")
        XCTAssertFalse(button("Create").isEnabled)
        capture("Occupied type path")
        replace(name, with: " Session ")
        tap("Create")
        XCTAssertTrue(app.textViews["note-text"].firstMatch.waitForExistence(timeout: 8))
        capture("Created type document")
        relaunch()
        sidebar()
        let created = button("sidebar.Session")
        XCTAssertTrue(created.waitForExistence(timeout: 8))
        capture("Created type after restart")
        undoFromSidebar()
        XCTAssertFalse(created.exists)
    }

    private func confirmDeletion() {
        procedure.press(forDuration: 0.8)
        tap("Delete type")
        XCTAssertTrue(button("Delete type").waitForExistence(timeout: 6))
        capture("Confirm type deletion")
    }

    func start() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(button("note.Check.md").waitForExistence(timeout: 20))
        sidebar()
        XCTAssertTrue(procedure.waitForExistence(timeout: 7))
        XCTAssertTrue(procedure.label.contains("Guides"))
    }

    func editProcedure() {
        procedure.press(forDuration: 0.8)
        tap("type.edit.Procedure")
        XCTAssertTrue(canonical.waitForExistence(timeout: 7))
        capture("Type settings")
    }

    func save() {
        tap("type.save")
        XCTAssertTrue(canonical.waitForNonExistence(timeout: 9))
    }

    func replace(_ field: XCUIElement, with value: String) {
        XCTAssertTrue(field.waitForExistence(timeout: 7))
        field.tap()
        let current = field.value as? String ?? ""
        if !current.isEmpty && current != field.placeholderValue {
            field.typeKey(.rightArrow, modifierFlags: .command)
            field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: current.count))
        }
        field.typeText(value)
    }

    func relaunch() {
        app.terminate()
        app.launch()
        XCTAssertTrue(button("note.Check.md").waitForExistence(timeout: 20))
    }

    func sidebar() {
        if phone {
            app.navigationBars.buttons.firstMatch.tap()
        } else if !button("sidebar.Inbox").isHittable {
            tap("tablet.toggleSidebar")
        }
        XCTAssertTrue(project.waitForExistence(timeout: 8))
    }

    private func undoFromSidebar() {
        tap("sidebar.Inbox")
        undo()
    }

    func undo() {
        tap("library.more")
        tap("Undo")
        XCTAssertTrue(button("library.more").wait(for: \.isEnabled, toEqual: true, timeout: 7))
        relaunch()
        sidebar()
    }

    private func dismissMenu() {
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.87, dy: 0.08)).tap()
    }

    func button(_ name: String) -> XCUIElement { app.buttons[name].firstMatch }

    func tap(_ name: String) {
        let target = button(name)
        XCTAssertTrue(target.wait(for: \.isHittable, toEqual: true, timeout: 8), name)
        target.tap()
    }

    func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
