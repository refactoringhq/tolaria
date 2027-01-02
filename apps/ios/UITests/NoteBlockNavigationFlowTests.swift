import XCTest

@MainActor
final class NoteBlockNavigationFlowTests: XCTestCase {
    private let app = XCUIApplication()

    func testJumpCentersAnOffscreenHeadingWithoutEditingTheDocument() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 10))
        let rows = String(repeating: "A\n", count: 40)
        editor.typeText("Trip\n\n" + rows + "## Harbor\n" + rows)
        tap("note.done")
        let original = try XCTUnwrap(editor.value as? String)
        let start = (original as NSString).range(of: "## Harbor").location
        XCTAssertNotEqual(start, NSNotFound)
        tap("note.jump")
        tap("note.jump.row.\(start)")
        let heading = app.buttons["note.section.0"].firstMatch
        XCTAssertTrue(heading.wait(for: \.isHittable, toEqual: true, timeout: 5))
        capture("Centered Harbor heading")
        XCTAssertEqual(heading.frame.midY, editor.frame.midY, accuracy: 34)
        XCTAssertEqual(editor.value as? String, original)
        XCTAssertFalse(app.buttons["note.done"].firstMatch.exists)
    }

    func testJumpToTableAndInspectExamplesWithoutChangingTheNote() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 10))
        editor.typeText("Trip\n\n## Route\n\n| Stop | Time |\n| --- | --- |\n| Beach | 8 |")
        tap("note.done")
        let original = try XCTUnwrap(editor.value as? String)
        let start = (original as NSString).range(of: "| Stop").location
        XCTAssertNotEqual(start, NSNotFound)
        tap("note.jump")
        let blocks = app.segmentedControls.buttons["All blocks"].firstMatch
        XCTAssertTrue(blocks.waitForExistence(timeout: 5))
        let table = app.buttons["note.jump.row.\(start)"].firstMatch
        XCTAssertFalse(table.exists)
        blocks.tap()
        XCTAssertTrue(table.waitForExistence(timeout: 4))
        XCTAssertTrue(table.label.contains("Stop"))
        capture("Note blocks")
        table.tap()
        XCTAssertTrue(blocks.waitForNonExistence(timeout: 5))
        XCTAssertEqual(editor.value as? String, original)
        tap("note.jump")
        tap("note.jump.examples")
        tap("note.jump.source")
        XCTAssertEqual(app.buttons["note.jump.source"].firstMatch.label, "Return to the editor")
        capture("Editor examples in Markdown")
        app.navigationBars["Editor examples"].buttons.firstMatch.tap()
        tap("Close table of contents")
        XCTAssertTrue(blocks.waitForNonExistence(timeout: 5))
        XCTAssertEqual(editor.value as? String, original)
    }

    private func tap(_ id: String) {
        let control = app.buttons[id].firstMatch
        XCTAssertTrue(control.waitForExistence(timeout: 10), id)
        control.tap()
    }

    private func capture(_ name: String) {
        let evidence = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        evidence.name = name
        evidence.lifetime = .keepAlways
        add(evidence)
    }
}
