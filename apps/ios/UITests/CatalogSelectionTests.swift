import XCTest

@MainActor
final class CatalogSelectionTests: XCTestCase {
    let app = XCUIApplication()

    // Only run against the disposable two-vault migration fixture with a superseded backup.
    func testCurrentCatalogWinsAndSwitchPersists() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_CATALOG_SELECTION"] == "1")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        checkList("Current", screenshot: "Vault at launch")
        app.showVaultSidebar().tap()
        let other = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Research")).firstMatch
        XCTAssertTrue(other.wait(for: \.isHittable, toEqual: true, timeout: 8))
        capture("Available vaults")
        other.tap()
        checkList("Reference", screenshot: "After switching")
        app.terminate()
        app.launch()
        checkList("Reference", screenshot: "After restart")
    }

    private func checkList(_ filename: String, screenshot: String) {
        let list = app.navigationBars.containing(.button, identifier: "library.more").firstMatch
        XCTAssertTrue(list.waitForExistence(timeout: 20))
        let found = app.buttons["note.\(filename).md"].firstMatch.waitForExistence(timeout: 6)
        capture(screenshot)
        XCTAssertTrue(found, "Expected \(filename) in the selected vault")
        XCTAssertFalse(app.buttons["note.Forgotten.md"].exists)
        XCTAssertFalse(list.buttons["sync.status"].exists)
        XCTAssertFalse(list.buttons["sidebar.sync"].exists)
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
