import XCTest

@MainActor
final class PaletteRenameTests: XCTestCase {
    let app = XCUIApplication()

    func testPaletteRenamesTheCurrentDraftAndKeepsItsHeadingAfterRelaunch() throws {
        continueAfterFailure = false
        let token = UUID().uuidString.prefix(6).lowercased()
        let title = "Blue Heron " + token
        let path = "blue-heron-" + token + ".md"
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.waitForExistence(timeout: 20))
        app.typeKey(.rightArrow, modifierFlags: [])
        compose.tap()
        let editor = app.textViews["note-text"].firstMatch
        let filename = app.buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        XCTAssertTrue(filename.waitForExistence(timeout: 5))
        let original = filename.label
        editor.typeText(title)
        editor.typeKey(.rightArrow, modifierFlags: [])
        XCTAssertNotEqual(original, path)
        renameToTitle()
        XCTAssertTrue(filename.wait(for: \.label, toEqual: path, timeout: 8))
        capture("Renamed draft")
        app.terminate()
        app.launch()
        let row = app.buttons["note." + path].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 20))
        XCTAssertTrue(row.label.contains(title))
        XCTAssertFalse(app.buttons["note." + original].firstMatch.exists)
        capture("The heading and filename after relaunch")
    }

    private func renameToTitle() {
        app.typeKey("k", modifierFlags: .command)
        let field = app.searchFields["Search"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        field.typeText("Rename the file")
        let match = NSPredicate(format: "label CONTAINS %@ AND selected == true", "Rename the file to match the title")
        XCTAssertTrue(app.buttons.matching(match).firstMatch.waitForExistence(timeout: 5))
        capture("Selected file command")
        field.typeText("\n")
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
