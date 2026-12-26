import XCTest

@MainActor
final class SearchKeyTests: XCTestCase {
    let app = XCUIApplication()

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        if app.state != .notRunning { app.terminate() }
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 15))
        let search = app.buttons["library.search"].firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 20))
        XCTAssertTrue(search.wait(for: \.isHittable, toEqual: true, timeout: 5))
    }

    func testOneDownOpensTheSecondQuickOpenResult() {
        let field = open("o", named: "Search notes")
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

    func testPaletteMovesOnceAndStopsAtBothEnds() {
        let field = open("k", named: "Search")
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
        let field = open("p", named: "Search notes")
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

    private func open(_ key: String, named label: String) -> XCUIElement {
        // Switch XCTest from software typing to hardware key events on relaunch.
        app.typeKey(.rightArrow, modifierFlags: [])
        app.typeKey(key, modifierFlags: .command)
        let field = app.searchFields[label].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 6))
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
