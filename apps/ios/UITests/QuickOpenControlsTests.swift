import XCTest

/// Uses the starter vault on either device. No edits are applied.
@MainActor
final class QuickOpenControlsTests: XCTestCase {
    private let app = XCUIApplication()

    func testRelationshipMenuAndFiltersStayInSyncWithTheSameSearch() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_WELCOME_TOUR"] = "0"
        app.launch()
        tap("library.search", timeout: 20)
        let field = app.searchFields["Search notes"].firstMatch
        XCTAssertTrue(field.wait(for: \.isHittable, toEqual: true, timeout: 6))
        field.typeText("AutoGit")
        let controls = ["search.filters", "search.relationships", "search.replace"]
        for name in controls {
            let item = app.buttons[name].firstMatch
            XCTAssertTrue(item.wait(for: \.isHittable, toEqual: true, timeout: 5), name)
            XCTAssertGreaterThanOrEqual(item.frame.height, 44, name)
            XCTAssertGreaterThanOrEqual(item.frame.width, 44, name)
        }
        XCTAssertEqual(app.buttons["search.filters"].firstMatch.label, "Filters")
        XCTAssertGreaterThan(app.buttons["search.filters"].firstMatch.frame.width, 50)
        capture("Quick Find actions")
        tap("search.relationships")
        tap("Has parent")
        let parent = app.buttons["search.relationship.parent"].firstMatch
        XCTAssertTrue(parent.wait(for: \.isSelected, toEqual: true, timeout: 6))
        tap("search.filters")
        let choice = app.buttons["filters.search.relationship.parent"].firstMatch
        XCTAssertTrue(choice.wait(for: \.isSelected, toEqual: true, timeout: 6))
        tap("filters.search.relationship.unlinked")
        tap("filters.done")
        let unlinked = app.buttons["search.relationship.unlinked"].firstMatch
        XCTAssertTrue(unlinked.waitForExistence(timeout: 6))
        XCTAssertFalse(parent.exists)
        capture("Unlinked notes")
        tap("search.relationships")
        tap("All")
        XCTAssertTrue(unlinked.waitForNonExistence(timeout: 6))
        XCTAssertEqual(field.value as? String, "AutoGit")
        tap("search.replace")
        let find = app.textFields["replace.query"].firstMatch
        XCTAssertTrue(find.waitForExistence(timeout: 6))
        XCTAssertEqual(find.value as? String, "AutoGit")
        tap("replace.close")
        XCTAssertTrue(field.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCTAssertEqual(field.value as? String, "AutoGit")
    }

    private func tap(_ key: String, timeout: TimeInterval = 6) {
        let control = app.buttons[key].firstMatch
        XCTAssertTrue(control.wait(for: \.isHittable, toEqual: true, timeout: timeout), key)
        control.tap()
    }

    private func capture(_ title: String) {
        let item = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        item.name = title
        item.lifetime = .keepAlways
        add(item)
    }
}
