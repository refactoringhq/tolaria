import XCTest

@MainActor
final class TitleRenameTests: XCTestCase {
    let app = XCUIApplication()

    func testRenameDuringReadFollowsTheNoteAndUndoSurvivesRelaunch() throws {
        continueAfterFailure = false
        guard let fixture = ProcessInfo.processInfo.environment["TOLARIA_TITLE_FIXTURE"] else {
            throw XCTSkip("Requires a disposable Harrier note")
        }
        let name = "Harrier " + fixture + ".md"
        let destination = "salt-marsh-" + fixture + ".md"
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_READ_DELAY_MS"] = "7400"
        app.launch()
        let original = app.buttons["note." + name].firstMatch
        XCTAssertTrue(original.waitForExistence(timeout: 20))
        original.tap()
        let cancel = app.buttons["note.read.cancel"].firstMatch
        XCTAssertTrue(cancel.waitForExistence(timeout: 3))
        original.swipeRight()
        let rename = app.buttons["editor-filename-title"].firstMatch
        capture("Rename while the note loads")
        XCTAssertTrue(rename.exists)
        XCTAssertTrue(rename.isEnabled)
        rename.tap()
        XCTAssertTrue(cancel.exists)
        let filename = app.buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(filename.wait(for: \.label, toEqual: destination, timeout: 12))
        capture("Renamed file in the editor")
        let undo = app.buttons["workspace.undo"].firstMatch
        XCTAssertTrue(undo.waitForExistence(timeout: 4))
        undo.tap()
        XCTAssertTrue(filename.wait(for: \.label, toEqual: name, timeout: 6))
        app.terminate()
        app.launch()
        XCTAssertTrue(original.waitForExistence(timeout: 20))
        XCTAssertFalse(app.buttons["note." + destination].firstMatch.exists)
        capture("Original path after Undo and relaunch")
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
