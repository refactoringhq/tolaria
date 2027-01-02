import XCTest

@MainActor
final class VaultReplacementFlowTests: XCTestCase {
    private let app = XCUIApplication()

    func testReviewMissAndCancelRestoresQuickFindQuery() {
        launch()
        open("MissingBodyToken9432")
        tap("replace.review")
        XCTAssertTrue(app.staticTexts["No matches"].firstMatch.waitForExistence(timeout: 10))
        XCTAssertFalse(button("replace.apply").exists)
        tap("replace.close")
        let find = app.searchFields["Search notes"].firstMatch
        XCTAssertTrue(find.wait(for: \.isHittable, toEqual: true, timeout: 8))
        XCTAssertEqual(find.value as? String, "MissingBodyToken9432")
        XCTAssertTrue(app.staticTexts["No results"].firstMatch.waitForExistence(timeout: 10))
        tap("search.commands")
        XCTAssertTrue(app.navigationBars["Command Palette"].firstMatch.waitForExistence(timeout: 8))
    }

    /// Disposable vault only. A.md contains "Friday48 twice Friday48" and
    /// B.md contains "Friday48". No other note contains this exact marker.
    func testReviewSelectionIsConfirmedAndUndoneOnce() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_REPLACE_FIXTURE"] == "1")
        launch()
        open("Friday48")
        let field = app.textFields["replace.value"].firstMatch
        XCTAssertTrue(field.wait(for: \.isHittable, toEqual: true, timeout: 6))
        field.tap()
        field.typeText("Sunday48")
        tap("replace.review")
        expectCount(matches: 3, notes: 2)
        capture("Exact replacements before selection")
        tap("replace.select.B.md")
        expectCount(matches: 2, notes: 1)
        tap("replace.apply")
        tap("replace.dismissConfirmation")
        expectCount(matches: 2, notes: 1)
        tap("replace.apply")
        tap("replace.confirm")
        tap("workspace.undo")
        open("Friday48")
        tap("replace.review")
        expectCount(matches: 3, notes: 2)
        capture("Original text after one Undo")
    }

    func testReadbackRetryCannotRunReplacementTwice() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_REPLACE_FIXTURE"] == "1")
        app.launchEnvironment["TOLARIA_FAIL_FIRST_LIST_REFRESH"] = "1"
        launch()
        open("Friday48")
        let field = app.textFields["replace.value"].firstMatch
        XCTAssertTrue(field.wait(for: \.isHittable, toEqual: true, timeout: 6))
        field.tap()
        field.typeText("Friday48 Friday48")
        tap("replace.review")
        expectCount(matches: 3, notes: 2)
        tap("replace.apply")
        tap("replace.confirm")
        tap("replace.refresh")
        open("Friday48")
        tap("replace.review")
        expectCount(matches: 6, notes: 2)
        tap("replace.close")
        app.typeKey(XCUIKeyboardKey.escape.rawValue, modifierFlags: [])
        tap("workspace.undo")
    }

    private func launch() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_WELCOME_TOUR"] = "0"
        app.launch()
    }

    private func open(_ query: String) {
        tap("library.search", timeout: 20)
        let field = app.searchFields["Search notes"].firstMatch
        XCTAssertTrue(field.wait(for: \.isHittable, toEqual: true, timeout: 6))
        field.typeText(query)
        tap("search.replace")
        XCTAssertTrue(app.textFields["replace.query"].firstMatch.waitForExistence(timeout: 6))
    }

    private func expectCount(matches: Int, notes: Int) {
        let count = app.staticTexts["replace.count"].firstMatch
        XCTAssertTrue(count.wait(for: \.label, toEqual: "Matches \(matches) · Notes \(notes)", timeout: 8))
    }

    private func button(_ key: String) -> XCUIElement { app.buttons[key].firstMatch }

    private func tap(_ key: String, timeout: TimeInterval = 10) {
        let control = button(key)
        XCTAssertTrue(control.wait(for: \.isHittable, toEqual: true, timeout: timeout), key)
        control.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
