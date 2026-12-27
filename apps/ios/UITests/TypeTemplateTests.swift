import XCTest

@MainActor
extension TypeDefinitionTests {
    func testUseEditedDefaultsAndTemplateForANewInstance() throws {
        start()
        editProcedure()
        let label = app.textFields["type.label"].firstMatch
        XCTAssertTrue(label.waitForExistence(timeout: 7))
        label.tap()
        label.typeKey("a", modifierFlags: .command)
        label.typeText("Handbooks")
        XCTAssertEqual(label.value as? String, "Handbooks")
        label.typeText("\n")
        openRow("type.template")
        let template = app.textViews["type.template.text"].firstMatch
        replace(template, with: "## Steps\n- [ ] Verify")
        XCTAssertEqual(template.value as? String, "## Steps\n- [ ] Verify")
        capture("Multiline type template")
        app.navigationBars["Template"].buttons.firstMatch.tap()
        XCTAssertTrue(template.waitForNonExistence(timeout: 5))
        let field = button("type.field.Priority")
        openRow("type.field.Priority")
        let value = app.descendants(matching: .any)["type.field.value"].firstMatch
        replace(value, with: "High")
        XCTAssertEqual(value.value as? String, "High")
        tap("type.field.done")
        XCTAssertTrue(field.waitForExistence(timeout: 7))
        capture("Changed property default")
        save()
        relaunch()
        sidebar()
        XCTAssertEqual(procedure.label.components(separatedBy: ", ").first, "Handbooks")
        procedure.press(forDuration: 0.8)
        tap("New Procedure")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 10))
        let body = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(body.contains("## Steps\n- [ ] Verify"))
        capture("New note from template")
        tap("note.properties")
        let priority = button("inspector.edit.Priority")
        XCTAssertTrue(priority.waitForExistence(timeout: 8))
        XCTAssertTrue([priority.label, priority.value as? String ?? ""].joined().contains("High"))
        let link = button("inspector.relationship.open.Atlas.md")
        if phone && !link.isHittable { priority.swipeUp() }
        capture("Inherited defaults")
        XCTAssertTrue(link.waitForExistence(timeout: 5))
    }

    private func openRow(_ id: String) {
        if !button(id).isHittable { app.swipeUp() }
        tap(id)
    }
}
