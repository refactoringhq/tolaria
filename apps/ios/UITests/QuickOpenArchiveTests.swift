import XCTest

/// Search active.md and Search archived.md contain JuniperQuartz after a long first paragraph.
@MainActor
final class QuickOpenArchiveTests: XCTestCase {
    let app = XCUIApplication()

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
    }

    override func tearDownWithError() throws { app.terminate() }

    func testSwitchScopesWithDeepMatchAndOpenArchivedNoteByReturn() {
        let search = app.buttons["library.search"].firstMatch
        XCTAssertTrue(search.wait(for: \.isHittable, toEqual: true, timeout: 15))
        search.tap()
        let field = app.searchFields["Search notes"].firstMatch
        XCTAssertTrue(field.wait(for: \.isHittable, toEqual: true, timeout: 6))
        field.typeText("JuniperQuartz")
        let current = result("Search active.md")
        let archived = result("Search archived.md")
        XCTAssertTrue(current.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCTAssertFalse(archived.exists)
        capture("Deep match in active notes")
        let picker = app.segmentedControls["search.scope"].firstMatch
        picker.buttons["Archive"].tap()
        XCTAssertTrue(archived.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCTAssertFalse(current.exists)
        XCTAssertEqual(field.value as? String, "JuniperQuartz")
        capture("Same query in Archive")
        picker.buttons["All Notes"].tap()
        XCTAssertTrue(current.waitForExistence(timeout: 5))
        XCTAssertFalse(archived.exists)
        picker.buttons["Archive"].tap()
        XCTAssertTrue(archived.waitForExistence(timeout: 5))
        field.typeText("\n")
        let filename = app.buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(filename.wait(for: \.label, toEqual: "Search archived.md", timeout: 7))
        capture("Archived result open")
    }

    func testImmediateDownAndReturnOpenSecondResultOfTheTypedQuery() {
        let search = app.buttons["library.search"].firstMatch
        XCTAssertTrue(search.wait(for: \.isHittable, toEqual: true, timeout: 15))
        search.tap()
        let field = app.searchFields["Search notes"].firstMatch
        XCTAssertTrue(field.wait(for: \.isHittable, toEqual: true, timeout: 6))
        field.typeText("ZephyrLookup")
        field.typeKey(.downArrow, modifierFlags: [])
        field.typeText("\n")
        let name = app.buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(name.wait(for: \.label, toEqual: "ZephyrLookup companion.md", timeout: 7))
        capture("Immediate Down and Return opened second result")
    }

    private func result(_ path: String) -> XCUIElement {
        let predicate = NSPredicate(format: "label CONTAINS %@ AND NOT (identifier BEGINSWITH 'note.')", path)
        return app.buttons.matching(predicate).firstMatch
    }

    private func capture(_ name: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }
}
