import XCTest

@MainActor
final class LocalVersionFlowTests: XCTestCase {
    private let app = XCUIApplication()

    func testInspectChangesAndExportEarlierMarkdownWithoutReplacingCurrentDraft() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 10))
        editor.typeText("Trip\n\nBlue sky")
        tap("note.done")
        history()
        tap("versions.close")
        editor.tap()
        editor.typeKey("a", modifierFlags: .command)
        editor.typeText("Trip\n\nRed sky")
        tap("note.done")
        let current = try XCTUnwrap(editor.value as? String)
        history()
        capture("Local version history")
        tap("versions.row.1")
        let earlier = app.staticTexts["versions.source"].firstMatch
        XCTAssertTrue(earlier.waitForExistence(timeout: 5))
        XCTAssertTrue(earlier.label.contains("Blue sky"))
        XCTAssertFalse(earlier.label.contains("Red sky"))
        app.segmentedControls.buttons["Changes"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["Blue sky"].firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Red sky"].firstMatch.exists)
        capture("Compare earlier and current Markdown")
        tap("versions.export")
        let export = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "Blue sky"))
        XCTAssertTrue(export.firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["file.share"].firstMatch.waitForExistence(timeout: 5))
        capture("Preview earlier Markdown for export")
        tap("Done")
        tap("versions.close")
        XCTAssertEqual(editor.value as? String, current)
    }

    func testRestoreAsCopyKeepsOriginalAvailable() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 10))
        editor.typeText("Trip\n\nBefore")
        tap("note.done")
        let before = try XCTUnwrap(editor.value as? String)
        history()
        tap("versions.close")
        editor.tap()
        editor.typeKey("a", modifierFlags: .command)
        editor.typeText("Trip\n\nAfter")
        tap("note.done")
        let after = try XCTUnwrap(editor.value as? String)
        history()
        tap("versions.row.1")
        tap("versions.restore")
        capture("Restore confirmation")
        tap("Cancel")
        XCTAssertTrue(app.buttons["versions.restore"].firstMatch.isHittable)
        tap("versions.restore")
        tap("Create copy")
        expect(before, in: editor)
        capture("Restored as a separate note")
        tap("note.more")
        app.tapEditorMenuItem("Navigation")
        app.tapEditorMenuItem("Go Back")
        expect(after, in: editor)
    }

    private func expect(_ text: String, in editor: XCUIElement) {
        let value = NSPredicate(format: "value == %@", text)
        let match = XCTNSPredicateExpectation(predicate: value, object: editor)
        wait(for: [match], timeout: 10)
    }

    private func history() {
        tap("note.more")
        app.tapEditorMenuItem("Version history")
        let current = app.buttons["versions.row.0"].firstMatch
        XCTAssertTrue(current.waitForExistence(timeout: 10))
    }

    private func tap(_ id: String) {
        let button = app.buttons[id].firstMatch
        XCTAssertTrue(button.wait(for: \.isHittable, toEqual: true, timeout: 10), id)
        button.tap()
    }

    private func capture(_ name: String) {
        let proof = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        proof.name = name
        proof.lifetime = .keepAlways
        add(proof)
    }
}
