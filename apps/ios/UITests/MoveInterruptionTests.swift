import XCTest

/// The host replaces a synthetic note only during the explicit handoff below.
@MainActor
final class MoveInterruptionTests: XCTestCase {
    let app = XCUIApplication()

    func testReplacingTheFileInvalidatesTheOpenDestinationSheet() throws {
        let tag = try fixture("TOLARIA_MOVE_REPLACEMENT")
        app.launchEnvironment["TOLARIA_FAIL_FIRST_FLAG_WRITE"] = "1"
        app.launch()
        let row = app.buttons["note.Migration " + tag + ".md"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 20))
        row.tap()
        tap("note.more")
        tap("File")
        tap("Move Note to Folder…")
        let folder = "Marsh " + tag
        tap(folder)
        let retry = app.alerts.buttons["Retry"].firstMatch
        XCTAssertTrue(retry.waitForExistence(timeout: 6))
        capture("Ready for external file replacement")
        RunLoop.current.run(until: Date().addingTimeInterval(6))
        retry.tap()
        let done = app.alerts.buttons["Done"].firstMatch
        XCTAssertTrue(done.waitForExistence(timeout: 8))
        capture("The original file has changed")
        done.tap()
        capture("After dismissing the stale request")
        XCTAssertTrue(app.buttons[folder].firstMatch.waitForNonExistence(timeout: 5))
        if UIDevice.current.userInterfaceIdiom == .phone && app.buttons["note.more"].firstMatch.exists {
            app.navigationBars.buttons.firstMatch.tap()
        }
        XCTAssertTrue(row.isHittable)
        XCTAssertTrue(row.label.contains("Replacement"))
        XCTAssertFalse(app.buttons["workspace.undo"].firstMatch.exists)
    }

    func testDoneAfterACommittedRenameRefreshesTheEditorPath() throws {
        let tag = try fixture("TOLARIA_RENAME_FIXTURE")
        app.launchEnvironment["TOLARIA_FAIL_FIRST_LIST_REFRESH"] = "1"
        app.launch()
        let old = "Migration " + tag + ".md"
        let row = app.buttons["note." + old].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 20))
        row.tap()
        tap("editor-filename-action")
        let field = app.textFields["editor-filename-input"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        field.tap()
        field.typeText("Checked")
        let proposed = try XCTUnwrap(field.value as? String)
        let name = proposed.hasSuffix(".md") ? proposed : proposed + ".md"
        XCTAssertTrue(name.contains("Checked"))
        tap("editor-filename-save")
        let done = app.alerts.buttons["Done"].firstMatch
        XCTAssertTrue(done.waitForExistence(timeout: 6))
        capture("Rename saved before the list refresh failed")
        done.tap()
        let title = app.buttons["editor-filename-action"].firstMatch
        let visible = title.waitForExistence(timeout: 7)
        capture("The editor after Done")
        XCTAssertTrue(visible)
        XCTAssertTrue(title.wait(for: \.label, toEqual: name, timeout: 5))
        app.terminate()
        app.launchEnvironment.removeValue(forKey: "TOLARIA_FAIL_FIRST_LIST_REFRESH")
        app.launch()
        XCTAssertTrue(app.buttons["note." + name].firstMatch.waitForExistence(timeout: 20))
        XCTAssertFalse(row.exists)
        capture("Renamed file after relaunch")
    }

    private func fixture(_ key: String) throws -> String {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        guard let tag = ProcessInfo.processInfo.environment[key] else {
            throw XCTSkip("Requires the disposable Harbor folder and host fixture")
        }
        return tag
    }

    private func tap(_ title: String) {
        let control = app.buttons[title].firstMatch
        XCTAssertTrue(control.waitForExistence(timeout: 6), title)
        control.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
