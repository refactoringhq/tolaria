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
        let references = "![](attachments/Summer.png)\n![Summer](tree.png)\n![[Summer.png]]"
        let body = "Summer\n" + references
        let result = try roundTrip(.images, body: body)
        XCTAssertTrue(result.original.contains(references))
        XCTAssertEqual(result.saved, result.original.replacingOccurrences(of: "\nSummer\n", with: "\nWinter\n"))
    }

    func testReplaceAllKeepsTheTableAndItsAlignmentAfterReopening() throws {
        let table = "| Name | Qty |\n| :--- | ---: |\n| T-shirt | 2 |"
        let result = try roundTrip(.table, body: table)
        XCTAssertTrue(result.original.contains(table), result.original)
        XCTAssertEqual(result.saved, result.original.replacingOccurrences(of: "T-shirt", with: "T shirt"))
    }

    func testReplaceAllPreservesCodeLanguageAfterReopening() throws {
        let example = "```swift\nlet n = 1\n```"
        let result = try roundTrip(.code, body: "swift guide\n\n" + example + "\n\nEnd")
        XCTAssertTrue(result.original.contains(example))
        XCTAssertTrue(result.saved.contains("Kotlin guide"))
        XCTAssertEqual(result.saved, result.original.replacingOccurrences(of: "swift guide", with: "Kotlin guide"))
    }

    func testReplaceAllPreservesLinkTargetsAndEquationsAfterReopening() throws {
        let equation = "$$\nSun + Moon\n$$"
        let prose = "Sun and [[Sun Map]]"
        let result = try roundTrip(.orbit, body: prose + "\n\n" + equation + "\n\nEnd")
        XCTAssertTrue(result.original.contains(prose), result.original)
        XCTAssertTrue(result.original.contains(equation), result.original)
        let expected = "Star and [[Sun Map|Star Map]]"
        XCTAssertEqual(result.saved, result.original.replacingOccurrences(of: prose, with: expected))
    }

    func testReplaceAllKeepsNestedStylesOnTheRemainingWord() throws {
        let sample = Sample(heading: "Colors ", query: "red green", replacement: "cyan", name: "decorations")
        let input = "red ==**green blue**=="
        let result = try roundTrip(sample, body: input)
        XCTAssertTrue(result.original.contains(input))
        XCTAssertEqual(result.saved, result.original.replacingOccurrences(of: input, with: "cyan ==**blue**=="))
    }

    func testEmptyReplacementDoesNotTurnStrikeIntoACodeFence() throws {
        let sample = Sample(heading: "Colors ", query: "red", replacement: "", name: "spaced strike")
        let input = "~~red ~~\nNext **paragraph**"
        let result = try roundTrip(sample, body: input)
        XCTAssertTrue(result.original.contains(input))
        XCTAssertEqual(result.saved, result.original.replacingOccurrences(of: "~~red ~~", with: " "))
    }

    private struct Sample {
        let heading: String
        let query: String
        let replacement: String
        let name: String

        static let images = Sample(heading: "Image ", query: "Summer", replacement: "Winter", name: "references")
        static let table = Sample(heading: "Shop ", query: "-", replacement: " ", name: "table")
        static let code = Sample(heading: "Snippet ", query: "swift", replacement: "Kotlin", name: "code")
        static let orbit = Sample(heading: "Orbit ", query: "Sun", replacement: "Star", name: "orbit")
    }

    private func roundTrip(_ sample: Sample, body: String) throws -> (original: String, saved: String) {
        let editor = compose()
        let title = sample.heading + UUID().uuidString.prefix(6)
        editor.typeText(title + "\n" + body)
        tap("note.done")
        let original = try XCTUnwrap(editor.value as? String)
        document(original, name: "Original " + sample.name)
        tap("note.more")
        tap("Replace in Note")
        _ = fill("Find", with: sample.query)
        if !sample.replacement.isEmpty { _ = fill("Replace", with: sample.replacement) }
        capture(sample.name.capitalized + " search matches")
        replaceAllAndReopen(title, in: editor)
        capture("Reopened " + sample.name)
        let saved = try XCTUnwrap(editor.value as? String)
        document(saved, name: "Saved " + sample.name)
        return (original, saved)
    }

    private func compose() -> XCUIElement {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 20))
        tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        return editor
    }

    private func replaceAllAndReopen(_ title: String, in editor: XCUIElement) {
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
