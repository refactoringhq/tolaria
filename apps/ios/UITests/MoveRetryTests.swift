import XCTest

@MainActor
final class MoveRetryTests: XCTestCase {
    let app = XCUIApplication()

    func testRetryMovesTheOriginalFileAndUndoRestoresItsPath() throws {
        continueAfterFailure = false
        guard let fixture = ProcessInfo.processInfo.environment["TOLARIA_MOVE_FIXTURE"] else {
            throw XCTSkip("Requires the disposable Harbor folder")
        }
        let name = "Migration " + fixture + ".md"
        let folder = "Marsh " + fixture
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_FAIL_FIRST_FLAG_WRITE"] = "1"
        app.launch()
        let original = app.buttons["note." + name].firstMatch
        let moved = app.buttons["note." + folder + "/" + name].firstMatch
        XCTAssertTrue(original.waitForExistence(timeout: 20))
        original.tap()
        tap("note.more")
        tap("File")
        capture("Note location actions")
        tap("Move Note to Folder…")
        tap(folder)
        let retry = app.alerts.buttons["Retry"].firstMatch
        let offered = retry.waitForExistence(timeout: 6)
        capture("Move destination after the interruption")
        XCTAssertTrue(offered)
        retry.tap()
        let undo = app.buttons["workspace.undo"].firstMatch
        XCTAssertTrue(undo.waitForExistence(timeout: 8))
        if UIDevice.current.userInterfaceIdiom == .phone && app.buttons["note.more"].firstMatch.exists {
            app.navigationBars.buttons.firstMatch.tap()
        }
        XCTAssertTrue(moved.waitForExistence(timeout: 2))
        XCTAssertFalse(original.exists)
        capture("Moved once")
        undo.tap()
        XCTAssertTrue(original.waitForExistence(timeout: 6))
        XCTAssertFalse(moved.exists)
        app.terminate()
        app.launchEnvironment.removeValue(forKey: "TOLARIA_FAIL_FIRST_FLAG_WRITE")
        app.launch()
        XCTAssertTrue(original.waitForExistence(timeout: 20))
        XCTAssertFalse(moved.exists)
        capture("Original path after Undo and relaunch")
    }

    private func tap(_ title: String) {
        let control = app.buttons[title].firstMatch
        XCTAssertTrue(control.waitForExistence(timeout: 5), title)
        control.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
