import XCTest

@MainActor
final class SearchKeyTests: XCTestCase {
    let app = XCUIApplication()

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        if app.state != .notRunning {
            app.terminate()
            XCTAssertTrue(app.wait(for: .notRunning, timeout: 8))
        }
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 15))
        let search = app.buttons["library.search"].firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 20))
        XCTAssertTrue(search.wait(for: \.isHittable, toEqual: true, timeout: 5))
    }

    func testSearchCancelClosesQuickOpenAndKeepsTheDocument() throws {
        let row = app.buttons.matching(NSPredicate(
            format: "identifier BEGINSWITH 'note.' AND identifier ENDSWITH[c] '.md'"
        )).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 8))
        row.tap()
        let input = app.textViews["note-text"].firstMatch
        XCTAssertTrue(input.waitForExistence(timeout: 8))
        let original = try XCTUnwrap(input.value as? String)
        input.tap()
        input.typeKey(.leftArrow, modifierFlags: [])
        app.typeKey("o", modifierFlags: .command)
        let field = searchField("Search notes")
        field.typeText("project")
        XCTAssertTrue(button("project-dashboard.md").waitForExistence(timeout: 6))
        cancelSearch(field)
        XCTAssertTrue(input.wait(for: \.isHittable, toEqual: true, timeout: 5))
        XCTAssertEqual(input.value as? String, original)
    }

    func testSearchCancelClosesFilteredPaletteWithoutRunningACommand() throws {
        let field = try openPalette()
        field.typeText("Go to A")
        XCTAssertTrue(button("Go to Archived").waitForExistence(timeout: 5))
        let list = app.buttons["library.search"].firstMatch
        cancelSearch(field)
        XCTAssertTrue(list.wait(for: \.isHittable, toEqual: true, timeout: 5))
        XCTAssertTrue(heading("Inbox").exists)
    }

    private func heading(_ title: String) -> XCUIElement {
        app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", title)).firstMatch
    }

    private func cancelSearch(_ field: XCUIElement) {
        capture("Focused search before Cancel")
        app.buttons["Cancel"].firstMatch.tap()
        let dismissed = field.waitForNonExistence(timeout: 5)
        capture("Workspace after Cancel")
        XCTAssertTrue(dismissed)
    }

    func testOneDownOpensTheSecondQuickOpenResult() {
        let field = openSearch()
        app.typeText("project")
        let first = button("project.md")
        let second = button("project-dashboard.md")
        XCTAssertTrue(second.waitForExistence(timeout: 5))
        capture("Quick Open initial result")
        XCTAssertEqual(first.label, "Project, project.md")
        selected(first, insteadOf: second)
        field.typeKey(.downArrow, modifierFlags: [])
        capture("Quick Open after one Down")
        selected(second, insteadOf: first)
        field.typeText("\n")
        let name = app.buttons["editor-filename-action"].firstMatch
        let opened = NSPredicate(format: "label == 'project-dashboard.md'")
        let result = XCTNSPredicateExpectation(predicate: opened, object: name)
        XCTAssertEqual(XCTWaiter.wait(for: [result], timeout: 8), .completed)
        capture("Second note opened")
    }

    func testPaletteMovesOnceAndStopsAtBothEnds() throws {
        let field = try openPalette()
        app.typeText("Go to A")
        let first = button("Go to All Notes")
        let second = button("Go to Archived")
        XCTAssertTrue(second.waitForExistence(timeout: 5))
        capture("Palette initial result")
        selected(first, insteadOf: second)
        field.typeKey(.upArrow, modifierFlags: [])
        selected(first, insteadOf: second)
        field.typeKey(.downArrow, modifierFlags: [])
        selected(second, insteadOf: first)
        field.typeKey(.downArrow, modifierFlags: [])
        selected(second, insteadOf: first)
        capture("Palette at the last result")
        field.typeText("\n")
        XCTAssertTrue(app.navigationBars["Archive"].firstMatch.waitForExistence(timeout: 6))
        capture("Archive opened")
    }

    func testEditingTheQueryResetsTheChoiceAndCommandPeriodDismisses() {
        let field = openSearch()
        app.typeText("projec")
        let first = button("project.md")
        let second = button("project-dashboard.md")
        XCTAssertTrue(second.waitForExistence(timeout: 5))
        app.typeKey(.downArrow, modifierFlags: [])
        capture("Query before reset")
        selected(second, insteadOf: first)
        app.typeKey("t", modifierFlags: [])
        selected(first, insteadOf: second)
        XCTAssertEqual(field.value as? String, "project")
        capture("First result restored after typing")
        app.typeKey(".", modifierFlags: .command)
        XCTAssertTrue(field.waitForNonExistence(timeout: 4))
        capture("Quick Open after Command Period")
        XCTAssertTrue(app.buttons["library.search"].firstMatch.isHittable)
        XCTAssertFalse(app.textViews["note-text"].firstMatch.exists)
    }

    private func openSearch() -> XCUIElement {
        app.buttons["library.search"].firstMatch.tap()
        return searchField("Search notes")
    }

    private func openPalette() throws -> XCUIElement {
        app.buttons["library.more"].firstMatch.tap()
        let commands = app.buttons.matching(NSPredicate(format: "label == 'Command Palette'"))
        let visible = try XCTUnwrap(commands.allElementsBoundByIndex.first(where: { $0.isHittable }))
        visible.tap()
        return searchField("Search")
    }

    private func searchField(_ label: String) -> XCUIElement {
        let field = app.searchFields[label].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        field.tap()
        return field
    }

    private func button(_ label: String) -> XCUIElement {
        let match = NSPredicate(format: "label CONTAINS %@ AND NOT (identifier BEGINSWITH 'note.')", label)
        return app.buttons.matching(match).firstMatch
    }

    private func selected(_ current: XCUIElement, insteadOf other: XCUIElement) {
        let predicate = NSPredicate(format: "selected == true")
        let chosen = XCTNSPredicateExpectation(predicate: predicate, object: current)
        XCTAssertEqual(XCTWaiter.wait(for: [chosen], timeout: 4), .completed, current.label)
        XCTAssertFalse(other.isSelected)
    }

    private func capture(_ title: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = title
        image.lifetime = .keepAlways
        add(image)
    }
}
