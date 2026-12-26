import XCTest

/// Only run on an isolated simulator with a disposable Files provider.
@MainActor
final class LocalRemovalTests: XCTestCase {
    let app = XCUIApplication()
    private var fixtureName = ""
    private var remove: XCUIElement { app.buttons["vault.removeCopy"].firstMatch }
    private var confirm: XCUIElement { app.buttons["vault.confirmRemoval"].firstMatch }
    private var row: XCUIElement {
        app.collectionViews.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", fixtureName)).firstMatch
    }

    override func setUpWithError() throws {
        continueAfterFailure = false
        let environment = ProcessInfo.processInfo.environment
        fixtureName = environment["TOLARIA_FOLDER_FIXTURE"] ?? ""
        try XCTSkipUnless(fixtureName.range(of: #"^QAImport[A-F0-9]{4,12}\z"#, options: .regularExpression) != nil,
                          "Requires a disposable Files fixture")
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(app.buttons["note.Aster.md"].firstMatch.waitForExistence(timeout: 25))
    }

    func testReviewAndRemoveOnlyTheLinkedAppCopy() throws {
        let query = app.navigationBars.descendants(matching: .any).matching(identifier: "vault.switcher")
        let switcher = try XCTUnwrap(query.allElementsBoundByIndex.first { $0.isHittable })
        XCTAssertTrue(switcher.label.contains(fixtureName))
        switcher.tap()
        let manage = app.buttons["Manage vaults"].firstMatch
        XCTAssertTrue(manage.waitForExistence(timeout: 8))
        manage.tap()
        try openReview()
        app.buttons["Cancel"].firstMatch.tap()
        XCTAssertTrue(row.waitForExistence(timeout: 6))
        capture("Cancel keeps both vaults")
        try openReview()
        remove.tap()
        XCTAssertTrue(confirm.waitForExistence(timeout: 6))
        capture("Confirm only the app copy")
        confirm.tap()
        let starter = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Getting Started")).firstMatch
        XCTAssertTrue(starter.waitForExistence(timeout: 12))
        XCTAssertTrue(row.waitForNonExistence(timeout: 8))
        capture("The original vault remains")
        starter.tap()
        XCTAssertTrue(app.buttons["library.search"].firstMatch.waitForExistence(timeout: 10))
        app.terminate()
        app.launch()
        XCTAssertTrue(app.buttons["library.search"].firstMatch.waitForExistence(timeout: 25))
        XCTAssertFalse(app.buttons["note.Aster.md"].firstMatch.exists)
        let active = try XCTUnwrap(query.allElementsBoundByIndex.first { $0.isHittable })
        XCTAssertTrue(active.label.contains("Getting Started"))
        capture("Starter vault after restart")
    }

    private func openReview() throws {
        XCTAssertTrue(row.waitForExistence(timeout: 8))
        capture("Selected vault in the manager")
        XCTAssertTrue(row.isHittable)
        XCTAssertEqual(row.label.components(separatedBy: ",").first, fixtureName)
        row.press(forDuration: 1.0)
        let option = NSPredicate(format: "label IN %@", ["Remove Vault from List", "Remove vault"])
        let action = app.buttons.matching(option).firstMatch
        XCTAssertTrue(action.waitForExistence(timeout: 8))
        action.tap()
        capture("Review vault removal")
        XCTAssertTrue(remove.waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["Remove from list"].firstMatch.exists)
        let message = NSPredicate(format: "label CONTAINS %@", "The original folder in Files stays unchanged.")
        XCTAssertTrue(app.staticTexts.matching(message).firstMatch.exists)
        capture("Keep Files or remove the app copy")
    }

    private func capture(_ title: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = title
        image.lifetime = .keepAlways
        add(image)
    }
}
