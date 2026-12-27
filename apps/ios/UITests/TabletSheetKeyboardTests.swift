import XCTest

@MainActor
extension TypeDefinitionTests {
    private var divider: XCUIElement { app.descendants(matching: .any)["tablet.divider"].firstMatch }

    func testTypeKeyboardLeavesTheCoveredWorkspaceInPlace() throws {
        try XCTSkipIf(phone)
        start()
        let original = divider.frame
        XCTAssertTrue(procedure.wait(for: \.isHittable, toEqual: true, timeout: 7))
        let sidebar = app.collectionViews["Sidebar"].firstMatch
        XCTAssertTrue(sidebar.waitForExistence(timeout: 5))
        let pane = sidebar.frame
        let row = procedure.frame
        let toggle = button("tablet.hideSidebar")
        let location = toggle.frame
        procedure.press(forDuration: 1.25)
        tap("type.edit.Procedure")
        exerciseTypeName("Type keyboard over sidebar") {
            // UIKit may extend the collection beneath the home indicator.
            // Compare the portion inside the workspace and the visible row itself.
            let bottom = min(sidebar.frame.maxY, original.maxY)
            XCTAssertEqual(bottom, min(pane.maxY, original.maxY), accuracy: 1)
            XCTAssertEqual(sidebar.frame.minY, pane.minY, accuracy: 1)
            XCTAssertEqual(self.procedure.frame.midY, row.midY, accuracy: 1)
        }
        XCTAssertTrue(toggle.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCTAssertEqual(toggle.frame.midY, location.midY, accuracy: 3)
        XCTAssertEqual(sidebar.frame.height, pane.height, accuracy: 3)
        XCTAssertEqual(procedure.frame.midY, row.midY, accuracy: 1)
        XCTAssertEqual(divider.frame.height, original.height, accuracy: 3)
        XCTAssertTrue(procedure.isHittable)
        XCTAssertTrue(procedure.label.contains("Guides"))
        capture("Sidebar after cancel")
    }

    func testTypeKeyboardFromListTitle() {
        start()
        procedure.tap()
        tap("type.title")
        exerciseTypeName("Type keyboard over list")
        XCTAssertTrue(button("type.title").isHittable)
        checkInlineFilter()
    }

    private func checkInlineFilter() {
        tap("library.more")
        tap("library.filter")
        let field = app.textFields["library.filterField"].firstMatch
        XCTAssertTrue(field.wait(for: \.isHittable, toEqual: true, timeout: 7))
        field.typeText("Absent")
        XCTAssertTrue(button("note.Check.md").waitForNonExistence(timeout: 6))
        if let keys = app.keyboards.allElementsBoundByIndex.first {
            XCTAssertLessThanOrEqual(field.frame.maxY, keys.frame.minY + 2)
        }
        capture("Inline filter after Type editor")
        tap("library.clearFilter")
        XCTAssertTrue(button("note.Check.md").waitForExistence(timeout: 7))
        XCTAssertTrue(button("library.compose").isHittable)
    }

    private func exerciseTypeName(_ name: String, checkSidebar: (() -> Void)? = nil) {
        XCTAssertTrue(canonical.waitForExistence(timeout: 7))
        let covered = phone ? nil : divider.frame
        let control = checkSidebar == nil ? "library.compose" : "tablet.hideSidebar"
        let position = button(control).frame
        canonical.tap()
        canonical.typeText("s")
        XCTAssertEqual(canonical.value as? String, "Procedures")
        capture(name)
        if let covered { checkCoveredFrame(covered, control: control, expected: position) }
        checkSidebar?()
        tap("Cancel")
        XCTAssertTrue(canonical.waitForNonExistence(timeout: 6))
    }

    func testQuickOpenKeepsListInPlaceAndReturnsToEditor() throws {
        try XCTSkipIf(phone)
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(button("note.Check.md").waitForExistence(timeout: 20))
        tap("note.Check.md")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        let original = divider.frame
        let position = button("library.compose").frame
        tap("library.search")
        let query = app.searchFields["Search notes"].firstMatch
        XCTAssertTrue(query.waitForExistence(timeout: 7))
        query.tap()
        query.typeText("Atlas")
        XCTAssertEqual(query.value as? String, "Atlas")
        capture("Search keyboard over note")
        checkCoveredFrame(original, control: "library.compose", expected: position)
        tap("Cancel")
        XCTAssertTrue(query.waitForNonExistence(timeout: 6))
        XCTAssertTrue(editor.wait(for: \.isHittable, toEqual: true, timeout: 7))
        XCTAssertEqual(divider.frame.height, original.height, accuracy: 3)
        editor.tap()
        let toolbar = button("Bold")
        XCTAssertTrue(toolbar.wait(for: \.isHittable, toEqual: true, timeout: 6))
        let compose = button("library.compose")
        XCTAssertTrue(compose.isHittable)
        XCTAssertLessThanOrEqual(compose.frame.maxY, toolbar.frame.minY + 2)
        capture("List controls above note keyboard")
        tap("note.done")
    }

    private func checkCoveredFrame(_ baseline: CGRect, control: String, expected: CGRect) {
        let keys = app.keyboards.firstMatch
        let input = keys.exists ? keys : button("Keyboard")
        XCTAssertTrue(input.waitForExistence(timeout: 5))
        let keyboard = input.frame.intersection(app.frame)
        XCTAssertGreaterThan(keyboard.height, 30)
        let current = divider.frame
        print("Workspace before", baseline, "covered", current, "keyboard", keyboard)
        XCTAssertGreaterThan(baseline.height, app.frame.height * 0.8)
        XCTAssertEqual(current.height, baseline.height, accuracy: 3)
        let actual = button(control).frame
        print(control, "before", expected, "covered", actual)
        XCTAssertGreaterThan(expected.midY, app.frame.height * 0.8)
        if control == "tablet.hideSidebar" {
            // UIKit lays out the native toolbar inside the keyboard area during presentation.
            XCTAssertGreaterThanOrEqual(expected.midY, keyboard.minY)
            XCTAssertGreaterThanOrEqual(actual.minY, keyboard.minY - 1)
            XCTAssertEqual(actual.midX, expected.midX, accuracy: 1)
        } else {
            XCTAssertEqual(actual.midY, expected.midY, accuracy: 3)
        }
    }
}
