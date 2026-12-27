import XCTest

@MainActor
extension ViewSidebarTests {
    func testChangeFilterColumnsAndSort() throws {
        try editActive()
        modifyRule()
        changeColumnsAndSort()
        capture("Updated definition")
        tap("view.save")
        XCTAssertTrue(titleField.waitForNonExistence(timeout: 7))
        relaunch()
        sidebar()
        capture("Saved views after restart")
        XCTAssertTrue(active.label.contains("Reading List"))
        active.tap()
        let spring = button("note.Spring.md")
        XCTAssertTrue(spring.waitForExistence(timeout: 5))
        XCTAssertTrue(atlas.waitForNonExistence(timeout: 5))
        XCTAssertTrue(beach.exists)
        XCTAssertLessThan(spring.frame.midY, beach.frame.midY)
        capture("Updated view membership")
        undo()
        relaunch()
        sidebar()
        capture("Restored definition")
        XCTAssertTrue(active.label.contains("open.yml"))
        active.tap()
        XCTAssertTrue(atlas.waitForExistence(timeout: 6))
        XCTAssertTrue(beach.waitForNonExistence(timeout: 6))
        capture("Original view membership")
    }

    func testCancelViewChanges() throws {
        try editActive()
        modifyRule()
        tap("Cancel")
        XCTAssertTrue(titleField.waitForNonExistence(timeout: 5))
        relaunch()
        sidebar()
        capture("Saved views after restart")
        XCTAssertTrue(active.label.contains("open.yml"))
        active.tap()
        XCTAssertTrue(atlas.waitForExistence(timeout: 6))
        XCTAssertTrue(beach.waitForNonExistence(timeout: 6))
        capture("Cancelled filter changes")
    }

    private var titleField: XCUIElement { app.textFields["view.name"].firstMatch }

    private func editActive() throws {
        try start()
        active.press(forDuration: 0.8)
        tap("Edit view")
        XCTAssertTrue(titleField.waitForExistence(timeout: 5))
        capture("Original definition")
        titleField.tap()
        titleField.typeText(" List")
        XCTAssertEqual(titleField.value as? String, "Reading List")
    }

    private func modifyRule() {
        tap("view.filters")
        let value = app.descendants(matching: .any)["view.value"].firstMatch
        XCTAssertTrue(value.waitForExistence(timeout: 5))
        XCTAssertEqual(value.value as? String, "Active")
        value.tap()
        value.typeKey(.rightArrow, modifierFlags: [])
        value.typeKey("a", modifierFlags: .command)
        value.typeText("Done")
        XCTAssertEqual(value.value as? String, "Done")
        capture("Revised status filter")
        returnToForm()
    }

    private func changeColumnsAndSort() {
        tap("view.sort")
        tap("Descending")
        capture("Title descending")
        returnToForm()
        tap("view.display")
        tap("status")
        capture("Status in note list")
        returnToForm()
    }

    private func returnToForm() {
        let back = app.navigationBars.buttons["Edit View"].firstMatch
        XCTAssertTrue(back.waitForExistence(timeout: 5))
        back.tap()
        XCTAssertTrue(titleField.waitForExistence(timeout: 5))
    }
}
