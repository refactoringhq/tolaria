import XCTest

@MainActor
final class RichReplaceTests: XCTestCase {
    let app = XCUIApplication()

    func testReplaceAllChangesListTextWithoutRemovingBullets() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        let title = "Packing " + UUID().uuidString.prefix(6)
        editor.typeText(title + "\n- first-name\nlast-name")
        tap("note.done")
        let original = editor.value as? String
        XCTAssertTrue(original?.contains("- first-name\n- last-name") == true, original ?? "")
        capture("Original list")
        document(original, name: "Original text")
        tap("note.more")
        tap("Replace in Note")
        let queryID = fill("Find", with: "-")
        let replacementID = fill("Replace", with: " ")
        capture("Replacement matches")
        tap("All")
        tap("Close find")
        capture("Edited list")
        let saved = editor.value as? String
        tap("note.more")
        tap("File")
        tap("Save Note")
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        app.terminate()
        app.launch()
        let row = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 15))
        row.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        capture("Reopened list")
        document(editor.value as? String, name: "Reopened text")
        XCTAssertEqual(editor.value as? String, saved)
        let expected = original?.replacingOccurrences(of: "-name", with: " name")
        XCTAssertEqual(saved, expected)
        XCTAssertEqual(queryID, "note.find.query")
        XCTAssertEqual(replacementID, "note.find.replacement")
    }

    func testReplaceAllPreservesImageReferencesAfterRelaunch() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        let title = "Image " + UUID().uuidString.prefix(6)
        let references = "![](attachments/Summer.png)\n![Summer](tree.png)\n![[Summer.png]]"
        editor.typeText(title + "\nSummer\n" + references)
        tap("note.done")
        let original = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(original.contains(references))
        document(original, name: "Original references")
        tap("note.more")
        tap("Replace in Note")
        _ = fill("Find", with: "Summer")
        _ = fill("Replace", with: "Winter")
        capture("Image search matches")
        tap("All")
        tap("Close find")
        tap("note.more")
        tap("File")
        tap("Save Note")
        app.terminate()
        app.launch()
        let row = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 15))
        row.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        capture("Reopened image references")
        let saved = try XCTUnwrap(editor.value as? String)
        document(saved, name: "Reopened references")
        XCTAssertEqual(saved, original.replacingOccurrences(of: "\nSummer\n", with: "\nWinter\n"))
    }

    private func tap(_ key: String) {
        let matches = NSPredicate(format: "identifier == %@ OR label == %@", key, key)
        let buttons = app.buttons.matching(matches)
        XCTAssertTrue(buttons.firstMatch.waitForExistence(timeout: 12))
        guard let action = buttons.allElementsBoundByIndex.first(where: { $0.isHittable }) else {
            return XCTFail("No visible button for \(key)")
        }
        action.tap()
    }

    private func fill(_ placeholder: String, with text: String) -> String {
        let matches = NSPredicate(format: "placeholderValue == %@", placeholder)
        let field = app.textFields.matching(matches).firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        field.tap()
        field.typeText(text)
        return field.identifier
    }

    private func document(_ text: String?, name: String) {
        let copy = XCTAttachment(string: text ?? "")
        copy.name = name
        copy.lifetime = .keepAlways
        add(copy)
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
