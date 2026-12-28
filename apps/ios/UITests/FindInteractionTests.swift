import XCTest

@MainActor
final class FindInteractionTests: XCTestCase {
    let app = XCUIApplication()
    private var query: XCUIElement { app.textFields["note.find.query"].firstMatch }
    private var replacement: XCUIElement { app.textFields["note.find.replacement"].firstMatch }
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }

    func testFindShortcutReturnsTypingToQueryWithoutEditingTheNote() throws {
        try openReplace()
        let original = try XCTUnwrap(editor.value as? String)
        query.typeText("plan")
        replacement.tap()
        replacement.typeText("draft")
        replacement.typeKey(.rightArrow, modifierFlags: [])
        capture("Replace focused")
        app.typeKey("f", modifierFlags: .command)
        XCTAssertTrue(replacement.waitForNonExistence(timeout: 5))
        capture("Find requested")
        app.typeKey("n", modifierFlags: [])
        XCTAssertEqual(query.value as? String, "plann")
        XCTAssertEqual(editor.value as? String, original)
        app.typeKey("f", modifierFlags: [.command, .alternate])
        XCTAssertTrue(replacement.waitForExistence(timeout: 5))
        app.typeKey("i", modifierFlags: [])
        XCTAssertEqual(query.value as? String, "planni")
        XCTAssertEqual(replacement.value as? String, "draft")
        XCTAssertEqual(editor.value as? String, original)
        capture("Replace reopened")
    }

    func testLargerTextKeepsBothFieldsReadableAndActionsReachable() throws {
        try openReplace(size: "UICTContentSizeCategoryAccessibilityL")
        query.typeText("planning")
        replacement.tap()
        replacement.typeText("workshop")
        capture("Accessible replacement")
        XCTAssertGreaterThanOrEqual(query.frame.width, 145)
        XCTAssertGreaterThanOrEqual(replacement.frame.width, 145)
        for label in ["Replace", "All", "Close find"] {
            let button = app.buttons[label].firstMatch
            XCTAssertTrue(button.isHittable, label)
            XCTAssertGreaterThanOrEqual(button.frame.height, 44, label)
        }
        let replaceHeight = app.buttons["Replace"].firstMatch.frame.height
        XCTAssertEqual(replaceHeight, app.buttons["All"].firstMatch.frame.height, accuracy: 1,
                       "Replace should fit on one line like All")
        app.buttons["Close find"].firstMatch.tap()
        XCTAssertTrue(query.waitForNonExistence(timeout: 5))
    }

    func testRenameUndoStaysAboveFindAndPreservesTheMatchedHeading() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US",
                               "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityL"]
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.wait(for: \.isHittable, toEqual: true, timeout: 20))
        compose.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        let file = app.buttons["editor-filename-action"].firstMatch
        let initial = file.label
        let title = "Workshop " + UUID().uuidString.prefix(5).lowercased()
        editor.typeText(title + "\nConfirm the room.")
        try chooseReplace()
        query.typeText("Workshop")
        let undo = app.buttons["workspace.undo"].firstMatch
        XCTAssertTrue(undo.wait(for: \.isHittable, toEqual: true, timeout: 10))
        capture("Rename during Find")
        XCTAssertLessThanOrEqual(undo.frame.maxY, query.frame.minY)
        XCTAssertEqual(undo.label, "Undo Rename")
        // XCTest subtracts fractional coordinates. Compare the rendered hit area in pixels.
        let scale = app.screenshot().image.scale
        XCTAssertGreaterThanOrEqual((undo.frame.height * scale).rounded(), 44 * scale)
        XCTAssertGreaterThanOrEqual((undo.frame.width * scale).rounded(), 44 * scale)
        XCTAssertTrue(app.buttons["note.metadata"].firstMatch.isHittable)
        XCTAssertNotEqual(file.label, initial)
        undo.tap()
        XCTAssertTrue(file.wait(for: \.label, toEqual: initial, timeout: 10))
        XCTAssertTrue((editor.value as? String)?.contains(title) == true)
        capture("Original name and intact heading")
    }

    private func openReplace(size: String = "UICTContentSizeCategoryL") throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US",
                               "-UIPreferredContentSizeCategoryName", size]
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.wait(for: \.isHittable, toEqual: true, timeout: 20))
        compose.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        editor.typeText("Workshop planning\nConfirm the room and prepare the agenda.")
        capture(size == "UICTContentSizeCategoryL" ? "Standard toolbar" : "Larger toolbar")
        try chooseReplace()
    }

    private func chooseReplace() throws {
        let done = app.buttons["note.done"].firstMatch
        XCTAssertTrue(done.wait(for: \.isHittable, toEqual: true, timeout: 4))
        done.tap()
        app.buttons["note.more"].firstMatch.tap()
        let actions = app.buttons.matching(NSPredicate(format: "label == %@", "Replace in Note"))
        XCTAssertTrue(actions.firstMatch.waitForExistence(timeout: 5))
        let action = try XCTUnwrap(actions.allElementsBoundByIndex.first(where: { $0.isHittable }))
        action.tap()
        XCTAssertTrue(query.wait(for: \.isHittable, toEqual: true, timeout: 5))
        XCTAssertTrue(replacement.wait(for: \.isHittable, toEqual: true, timeout: 5))
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
