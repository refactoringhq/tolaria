import XCTest

/// The starter vault contains autogit.md, a child of Tolaria with onboarding: 8.
@MainActor
final class QuickOpenFacetFlowTests: XCTestCase {
    private let app = XCUIApplication()

    func testCombineRelationshipAndPropertyThenResetWithoutLosingQuery() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_WELCOME_TOUR"] = "0"
        app.launch()
        tap("library.search", timeout: 20)
        let query = app.searchFields["Search notes"].firstMatch
        XCTAssertTrue(query.wait(for: \.isHittable, toEqual: true, timeout: 6))
        query.typeText("AutoGit")
        let match = app.buttons.matching(NSPredicate(
            format: "label CONTAINS %@ AND NOT (identifier BEGINSWITH 'note.')", "autogit.md"
        )).firstMatch
        XCTAssertTrue(match.waitForExistence(timeout: 6))
        tap("search.filters")
        tap("filters.search.relationship.parent")
        capture("Has parent in Quick Find filters")
        let add = app.buttons["filters.property.add"].firstMatch
        if !add.isHittable { app.swipeUp() }
        tap("filters.property.add")
        fill("filters.field", "onboarding")
        fill("filters.value", "8")
        tap("filters.property.apply")
        tap("filters.done")
        XCTAssertTrue(app.buttons["search.property"].firstMatch.waitForExistence(timeout: 6))
        XCTAssertTrue(match.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCTAssertEqual(query.value as? String, "AutoGit")
        capture("Matches inside both filters")
        tap("search.filters")
        tap("filters.search.relationship.unlinked")
        tap("filters.done")
        XCTAssertTrue(app.buttons["search.broaden"].firstMatch.waitForExistence(timeout: 6))
        XCTAssertFalse(match.exists)
        capture("Unlinked notes exclude the child")
        tap("search.filters")
        tap("filters.reset")
        tap("filters.done")
        XCTAssertTrue(match.waitForExistence(timeout: 6))
        XCTAssertEqual(query.value as? String, "AutoGit")
        XCTAssertFalse(app.buttons["search.property"].firstMatch.exists)
        capture("Search text survives reset")
    }

    private func fill(_ identifier: String, _ text: String) {
        let input = app.textFields[identifier].firstMatch
        XCTAssertTrue(input.wait(for: \.isHittable, toEqual: true, timeout: 6))
        input.tap()
        input.typeText(text)
    }

    private func tap(_ identifier: String, timeout: TimeInterval = 6) {
        let button = app.buttons[identifier].firstMatch
        XCTAssertTrue(button.wait(for: \.isHittable, toEqual: true, timeout: timeout), identifier)
        button.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
