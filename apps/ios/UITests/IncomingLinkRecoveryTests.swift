#if DEBUG && targetEnvironment(simulator)
import XCTest

@MainActor
final class IncomingLinkRecoveryTests: XCTestCase {
    let app = XCUIApplication()
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }

    func testRetryCompletesTheOriginalLinkOnlyAfterSavingTheDraft() throws {
        let (title, source) = try interruptSave()
        app.buttons["Retry"].firstMatch.tap()
        let guide = NSPredicate(format: "value CONTAINS %@", "# Editor")
        let opened = XCTNSPredicateExpectation(predicate: guide, object: editor)
        XCTAssertEqual(XCTWaiter.wait(for: [opened], timeout: 8), .completed)
        capture("Requested guide after retry")
        checkSaved(title, source: source)
    }

    func testNewNavigationSupersedesTheFailedDestination() throws {
        let (title, source) = try interruptSave()
        if UIDevice.current.userInterfaceIdiom == .phone {
            app.navigationBars.buttons.element(boundBy: 0).tap()
            XCTAssertTrue(editor.waitForNonExistence(timeout: 7))
        } else {
            let pattern = "identifier BEGINSWITH 'note.' AND identifier ENDSWITH '.md' "
                + "AND NOT (label CONTAINS %@) AND identifier != 'note.tolaria-editor.md'"
            let row = app.buttons.matching(NSPredicate(format: pattern, title)).firstMatch
            let filename = String(row.identifier.dropFirst(5))
            row.tap()
            let file = app.buttons["editor-filename-action"].firstMatch
            XCTAssertTrue(file.wait(for: \.label, toEqual: filename, timeout: 6))
        }
        let guide = app.buttons.matching(NSPredicate(format: "label == 'tolaria-editor.md'")).firstMatch
        let unwanted = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == true"), object: guide)
        unwanted.isInverted = true
        XCTAssertEqual(XCTWaiter.wait(for: [unwanted], timeout: 2), .completed)
        capture("New navigation respected")
        checkSaved(title, source: source)
    }

    private func interruptSave() throws -> (String, String) {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_REHEARSE_UPDATE"] = "1"
        app.launch()
        XCTAssertTrue(app.buttons["library.search"].firstMatch.waitForExistence(timeout: 20))
        app.buttons["library.compose"].firstMatch.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        let title = "Beacon " + UUID().uuidString.prefix(6)
        editor.typeText(title + "\nRoute for tomorrow")
        let source = try XCTUnwrap(editor.value as? String)
        let url = try XCTUnwrap(URL(string: "tolaria://getting-started/tolaria-editor.md"))
        XCUIDevice.shared.system.open(url)
        let message = "Could not save local changes. Retry saving before switching or syncing vaults."
        XCTAssertTrue(app.alerts.staticTexts[message].firstMatch.waitForExistence(timeout: 7))
        app.alerts.buttons["Done"].firstMatch.tap()
        let retry = app.buttons["Retry"].firstMatch
        XCTAssertTrue(retry.waitForExistence(timeout: 5))
        XCTAssertEqual(editor.value as? String, source)
        capture("Original draft during the failed save")
        return (String(title), source)
    }

    private func checkSaved(_ title: String, source: String) {
        app.terminate()
        app.launchEnvironment.removeValue(forKey: "TOLARIA_REHEARSE_UPDATE")
        app.launch()
        let row = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 16))
        row.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        XCTAssertEqual(editor.value as? String, source)
        capture("Recovered draft on disk")
    }

    private func capture(_ title: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = title
        image.lifetime = .keepAlways
        add(image)
    }
}
#endif
