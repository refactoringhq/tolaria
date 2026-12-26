import XCTest

@MainActor
final class CombinedToolbarTests: XCTestCase {
    let app = XCUIApplication()

    func testBoldAndItalicComposeAndSurviveReopening() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        try tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        let title = "Field " + UUID().uuidString.prefix(6)
        editor.typeText(title + "\n")
        try format("Bold")
        try format("Italic")
        editor.typeText("Morning")
        capture("Combined toolbar")
        try tap("note.done")
        let original = try XCTUnwrap(editor.value as? String)
        capture("Styled emphasis")
        let copy = XCTAttachment(string: original)
        copy.name = "Emphasis source"
        copy.lifetime = .keepAlways
        add(copy)
        XCTAssertTrue(original.contains("***Morning***"), original)
        try tap("note.more")
        try tap("File")
        try tap("Save Note")
        app.terminate()
        app.launch()
        let row = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 15))
        row.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        capture("Reopened emphasis")
        XCTAssertEqual(editor.value as? String, original)
    }

    func testRemovingBoldFromOneWordKeepsItsNeighborsStyled() throws {
        try checkMiddleWord("Bold", expected: "**red** green **blue**")
    }

    func testAddingItalicToOneWordPreservesTheOuterBoldPhrase() throws {
        try checkMiddleWord("Italic", expected: "**red *green* blue**")
    }

    private func checkMiddleWord(_ action: String, expected: String) throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        try tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        let title = "Colors " + UUID().uuidString.prefix(6)
        editor.typeText(title + "\n**red green blue**")
        for _ in 0..<7 { editor.typeKey(.leftArrow, modifierFlags: []) }
        for _ in 0..<5 { editor.typeKey(.leftArrow, modifierFlags: .shift) }
        capture(action + " middle word selected")
        let before = try XCTUnwrap(editor.value as? String)
        attachMarkdown(before, name: action + " before")
        try format(action)
        let changed = try XCTUnwrap(editor.value as? String)
        capture(action + " applied to middle word")
        XCTAssertEqual(changed, before.replacingOccurrences(of: "**red green blue**", with: expected))
        app.typeKey("z", modifierFlags: .command)
        XCTAssertEqual(editor.value as? String, before)
        app.typeKey("z", modifierFlags: [.command, .shift])
        XCTAssertEqual(editor.value as? String, changed)
        try tap("note.done")
        try tap("note.more")
        try tap("File")
        try tap("Save Note")
        app.terminate()
        app.launch()
        let row = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 15))
        row.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        capture(action + " after relaunch")
        let after = try XCTUnwrap(editor.value as? String)
        attachMarkdown(after, name: action + " after")
        XCTAssertEqual(after, changed)
    }

    private func attachMarkdown(_ text: String, name: String) {
        let copy = XCTAttachment(string: text)
        copy.name = name
        copy.lifetime = .keepAlways
        add(copy)
    }

    private func format(_ label: String) throws {
        let options = app.buttons.matching(identifier: label)
        if let quick = options.allElementsBoundByIndex.first(where: { $0.isHittable }) {
            quick.tap()
            return
        }
        try tap("Formatting")
        try tap(label)
    }

    private func tap(_ key: String) throws {
        let predicate = NSPredicate(format: "label == %@ OR identifier == %@", key, key)
        let buttons = app.buttons.matching(predicate)
        XCTAssertTrue(buttons.firstMatch.waitForExistence(timeout: 12), key)
        let button = try XCTUnwrap(buttons.allElementsBoundByIndex.first(where: { $0.isHittable }), key)
        button.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
