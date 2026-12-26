#if DEBUG && targetEnvironment(simulator)
import XCTest

@MainActor
final class UpdateRecoveryTests: XCTestCase {
    let app = XCUIApplication()
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var install: XCUIElement { app.buttons["settings.rehearseUpdate"].firstMatch }
    private var destination: XCUIElement { app.staticTexts["settings.destinationReached"].firstMatch }

    func testInterruptedUpdateKeepsTheDraftEditableAndRetriesBeforeOpening() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_REHEARSE_UPDATE"] = "1"
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.waitForExistence(timeout: 15))
        compose.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        let title = "Winter \(UUID().uuidString.prefix(6))"
        editor.typeText(title + "\nFresh snow")
        let first = try XCTUnwrap(editor.value as? String)
        openSettings()
        answer("Cancel")
        XCTAssertFalse(destination.exists)
        answer("Restart Now")
        acknowledge("Could not save local changes. Retry saving before switching or syncing vaults.")
        XCTAssertFalse(destination.exists)
        closeSettings()
        XCTAssertEqual(editor.value as? String, first)
        capture("Draft retained after the interrupted save")
        editor.tap()
        editor.typeText(" again")
        let revised = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(revised.contains("again"))
        openSettings()
        answer("Restart Now")
        acknowledge("Could not update. Your notes are unchanged.")
        XCTAssertTrue(destination.waitForExistence(timeout: 4))
        closeSettings()
        XCTAssertEqual(editor.value as? String, revised)
        capture("Saved before the unavailable destination")
        app.terminate()
        app.launchEnvironment.removeValue(forKey: "TOLARIA_REHEARSE_UPDATE")
        app.launch()
        let row = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 12))
        row.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        XCTAssertEqual(editor.value as? String, revised)
        capture("Cold launch after retry")
    }

    private func openSettings() {
        editor.typeKey(.rightArrow, modifierFlags: [])
        editor.typeKey(",", modifierFlags: .command)
        XCTAssertTrue(install.waitForExistence(timeout: 6))
        if !install.isHittable {
            app.collectionViews.containing(.any, identifier: "settings.releaseChannel").firstMatch.swipeUp()
        }
    }

    private func answer(_ button: String) {
        install.tap()
        let choice = app.alerts.buttons[button].firstMatch
        XCTAssertTrue(choice.waitForExistence(timeout: 4))
        choice.tap()
        XCTAssertTrue(choice.waitForNonExistence(timeout: 4))
    }

    private func acknowledge(_ message: String) {
        XCTAssertTrue(app.alerts.staticTexts[message].firstMatch.waitForExistence(timeout: 6))
        capture(message)
        app.alerts.buttons["Done"].firstMatch.tap()
        XCTAssertTrue(app.alerts.firstMatch.waitForNonExistence(timeout: 4))
    }

    private func closeSettings() {
        app.navigationBars["Settings"].buttons["Done"].firstMatch.tap()
        XCTAssertTrue(install.waitForNonExistence(timeout: 4))
        XCTAssertTrue(editor.waitForExistence(timeout: 4))
    }

    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
#endif
