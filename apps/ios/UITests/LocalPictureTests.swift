import XCTest

@MainActor
final class LocalPictureTests: XCTestCase {
    let app = XCUIApplication()
    private let filename = "1776368405939-CleanShot_2026-04-16_at_21.39.35_2x.png"
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var picture: XCUIElement { app.buttons["note.picture.0"].firstMatch }

    func testLocalPictureStaysInTheEditorAndMarkdownStaysPortable() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        let title = "Offline " + String(UUID().uuidString.prefix(6))
        let markup = "![Guide](attachments/" + filename + ")"
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        editor.typeText(title + "\n" + markup + "\n")
        let loaded = picture.waitForExistence(timeout: 6)
        capture("Local picture while typing")
        XCTAssertTrue(loaded)
        checkPreview()
        editor.typeText("Still writing")
        tap("note.done")
        let body = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(body.contains(title + "\n" + markup + "\nStill writing"), body)
        mode("Open the raw editor")
        XCTAssertTrue(picture.waitForNonExistence(timeout: 4))
        let source = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(source.hasPrefix("---\ntype: Note\n---"))
        XCTAssertTrue(source.hasSuffix(body))
        capture("Portable Markdown")
        mode("Return to the editor")
        checkPreview()
        tap("note.more")
        tap("File")
        tap("Save Note")
        app.terminate()
        app.launch()
        let row = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 15))
        row.tap()
        checkPreview()
        XCTAssertEqual(editor.value as? String, body)
        capture("Reopened local picture")
        picture.tap()
        XCTAssertTrue(app.buttons["file.actions"].firstMatch.waitForExistence(timeout: 6))
        capture("Preview original")
        tap("Done")
        XCTAssertTrue(app.buttons["file.actions"].firstMatch.waitForNonExistence(timeout: 4))
        tap("note.more")
        tap("note.reader.toggle")
        tap("Guide")
        XCTAssertTrue(app.buttons["file.actions"].firstMatch.waitForExistence(timeout: 6))
        capture("Reader original")
    }

    private func checkPreview() {
        XCTAssertTrue(picture.waitForExistence(timeout: 6))
        XCTAssertEqual(picture.label, "Guide")
        XCTAssertGreaterThan(picture.frame.width, 100)
        XCTAssertGreaterThan(picture.frame.height, 100)
        XCTAssertTrue(editor.frame.intersects(picture.frame))
    }

    private func mode(_ label: String) {
        let control = app.buttons[label].firstMatch
        if !control.exists || !control.isHittable { tap("note.more") }
        tap(label)
    }

    private func tap(_ id: String) {
        let matches = app.buttons.matching(NSPredicate(format: "identifier == %@ OR label == %@", id, id))
        XCTAssertTrue(matches.firstMatch.waitForExistence(timeout: 10), id)
        guard let item = matches.allElementsBoundByIndex.first(where: { $0.isHittable }) else {
            return XCTFail("No visible button for \(id)")
        }
        item.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
