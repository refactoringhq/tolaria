import XCTest

/// Opt in with an isolated development container. The host repairs the
/// synthetic catalog or note after the second failed read, with the app open.
@MainActor
final class VaultRecoveryTests: XCTestCase {
    let app = XCUIApplication()
    private var retry: XCUIElement { app.buttons["vault-recovery-retry"].firstMatch }
    private var manage: XCUIElement { app.buttons["Manage vaults"].firstMatch }
    private var search: XCUIElement { app.buttons["library.search"].firstMatch }
    private var note: XCUIElement { app.buttons["note.Field.md"].firstMatch }
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }

    override func setUpWithError() throws {
        continueAfterFailure = false
        let environment = ProcessInfo.processInfo.environment
        try XCTSkipUnless(environment["TOLARIA_RECOVERY_FIXTURE"] == "harbor",
                          "Requires an isolated catalog and the repair runner")
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    }

    func testUnreadableCatalogRetainsRetryAndAColdDestination() throws {
        if app.state != .notRunning { app.terminate() }
        app.open(try XCTUnwrap(URL(string: "tolaria://harbor/Field.md")))
        try verifyPersistentFailure(selectable: false)
        retry.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 20))
        XCTAssertTrue((editor.value as? String)?.contains("Waiting for the tide.") == true)
        capture("Requested note after catalog repair")
        try restart()
    }

    func testRetryReopensTheSavedSelectionAfterIndexRepair() throws {
        app.launch()
        try verifyPersistentFailure(selectable: true)
        retry.tap()
        XCTAssertTrue(search.waitForExistence(timeout: 20))
        XCTAssertFalse(retry.exists)
        XCTAssertTrue(note.waitForExistence(timeout: 8))
        note.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 10))
        XCTAssertTrue((editor.value as? String)?.contains("Waiting for the tide.") == true)
        capture("Saved selection after index repair")
        try restart()
    }

    func testMissingVaultCanBeReplacedExplicitly() throws {
        app.open(try XCTUnwrap(URL(string: "tolaria://missing/Field.md")))
        try selectHarbor()
        XCTAssertTrue(search.waitForExistence(timeout: 20))
        XCTAssertTrue(note.waitForExistence(timeout: 8))
        XCTAssertFalse(app.alerts.firstMatch.exists)
        XCTAssertFalse(retry.exists)
        try restart()
    }

    func testSelectingTheRequestedVaultKeepsItsDestination() throws {
        app.open(try XCTUnwrap(URL(string: "tolaria://harbor/Field.md")))
        try selectHarbor()
        XCTAssertTrue(editor.waitForExistence(timeout: 10))
        XCTAssertTrue((editor.value as? String)?.contains("Waiting for the tide.") == true)
        capture("Selected vault matches the request")
        try restart()
    }

    private func selectHarbor() throws {
        XCTAssertTrue(retry.waitForExistence(timeout: 20))
        XCTAssertTrue(manage.isHittable)
        capture("Missing selected vault")
        manage.tap()
        let other = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Harbor,'")).firstMatch
        XCTAssertTrue(other.waitForExistence(timeout: 8))
        capture("Choose another vault")
        other.tap()
    }

    func testIntentionallyEmptyCatalogOpensManagement() {
        app.launch()
        let open = app.buttons["Open local folder"].firstMatch
        XCTAssertTrue(open.waitForExistence(timeout: 20))
        XCTAssertTrue(open.isHittable)
        XCTAssertFalse(retry.exists)
        XCTAssertFalse(search.exists)
        capture("No selection is a valid state")
    }

    private func verifyPersistentFailure(selectable: Bool) throws {
        let visible = retry.waitForExistence(timeout: 12)
        capture("Initial failure")
        XCTAssertTrue(visible)
        XCTAssertFalse(app.alerts.firstMatch.exists)
        XCTAssertFalse(app.buttons["Open local folder"].firstMatch.exists)
        XCTAssertFalse(app.buttons["library.compose"].firstMatch.exists)
        XCTAssertEqual(manage.exists, selectable)
        if selectable {
            XCTAssertTrue(note.exists)
            XCTAssertFalse(note.isEnabled)
            XCTAssertTrue(app.buttons["startup.browse"].firstMatch.isEnabled)
        }
        retry.tap()
        XCTAssertTrue(retry.wait(for: \.isHittable, toEqual: true, timeout: 10))
        XCTAssertFalse(app.alerts.firstMatch.exists)
        XCTAssertFalse(search.exists)
        XCTAssertFalse(editor.exists)
        capture("Ready for fixture repair")
        // Give the external fixture time to swap in the repaired bytes.
        let premature = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == true"), object: search)
        premature.isInverted = true
        wait(for: [premature], timeout: 3)
        XCTAssertTrue(retry.isHittable)
    }

    private func restart() throws {
        app.terminate()
        app.launch()
        XCTAssertTrue(search.waitForExistence(timeout: 20))
        XCTAssertTrue(note.waitForExistence(timeout: 10))
        XCTAssertFalse(retry.exists)
        if app.buttons["tablet.toggleList"].firstMatch.exists {
            app.verifyDocument("Field.md")
            XCTAssertTrue(note.isSelected)
        } else {
            XCTAssertFalse(editor.exists)
        }
        capture("Reopened Harbor after restart")
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
