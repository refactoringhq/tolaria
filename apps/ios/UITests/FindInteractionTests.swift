import XCTest

@MainActor
final class FindInteractionTests: XCTestCase {
    let app = XCUIApplication()
    private var query: XCUIElement { app.textFields["note.find.query"].firstMatch }
    private var replacement: XCUIElement { app.textFields["note.find.replacement"].firstMatch }
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }

    func testShiftCommandFSearchesTheVaultFromAnActiveEditor() throws {
        startNote()
        editor.typeText("Trip ideas\nBring a notebook")
        let original = try XCTUnwrap(editor.value as? String)
        editor.typeKey("f", modifierFlags: [.command, .shift])
        let field = app.searchFields["Search notes"].firstMatch
        XCTAssertTrue(field.wait(for: \.isHittable, toEqual: true, timeout: 5))
        field.typeText("notebook")
        XCTAssertFalse(query.exists)
        capture("Vault search over a draft")
        app.buttons["Cancel"].firstMatch.tap()
        XCTAssertTrue(field.waitForNonExistence(timeout: 5))
        XCTAssertEqual(editor.value as? String, original)
        app.typeKey("f", modifierFlags: .command)
        XCTAssertTrue(query.waitForExistence(timeout: 5))
    }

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
        startNote(size: "UICTContentSizeCategoryAccessibilityL")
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

    func testUndoRenameKeepsTheSecondMatchAndReplacementFocus() throws {
        // Let the keyboard settle before the short-lived Undo notice counts down.
        app.launchEnvironment["TOLARIA_DELAY_AUTO_NAME"] = "1"
        startNote(size: "UICTContentSizeCategoryAccessibilityL")
        let file = app.buttons["editor-filename-action"].firstMatch
        let initial = file.label
        let heading = "Harbor " + UUID().uuidString.prefix(5).lowercased()
        editor.typeText(heading + "\nHarbor walk")
        try chooseReplace()
        query.typeText("Harbor")
        app.buttons["Next match"].firstMatch.tap()
        replacement.tap()
        replacement.typeText("Coas")
        replacement.typeKey(.rightArrow, modifierFlags: [])
        let second = app.staticTexts["2 / 2"].firstMatch
        XCTAssertTrue(second.exists)
        let undo = app.buttons["workspace.undo"].firstMatch
        XCTAssertTrue(undo.wait(for: \.isHittable, toEqual: true, timeout: 5))
        capture("Second match before Undo Rename")
        undo.tap()
        XCTAssertTrue(file.wait(for: \.label, toEqual: initial, timeout: 8))
        capture("Second match after Undo Rename")
        XCTAssertTrue(second.exists)
        app.typeKey("t", modifierFlags: [])
        XCTAssertEqual(query.value as? String, "Harbor")
        XCTAssertEqual(replacement.value as? String, "Coast")
        app.buttons["Replace"].firstMatch.tap()
        XCTAssertTrue((editor.value as? String)?.contains(heading + "\nCoast walk") == true)
        capture("Replaced only the second match")
    }

    func testNamingABlankNoteDuringFindKeepsItAfterLeaving() throws {
        let compose = startNote()
        try chooseReplace()
        let file = app.buttons["editor-filename-action"].firstMatch
        file.tap()
        let field = app.textFields["editor-filename-input"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        capture("Generated filename ready to replace")
        field.typeText("Reserved")
        capture("Typed name during Find")
        XCTAssertEqual(field.value as? String, "Reserved")
        let name = "Reserved.md"
        app.buttons["editor-filename-save"].firstMatch.tap()
        XCTAssertTrue(file.wait(for: \.label, toEqual: name, timeout: 8))
        capture("Named blank note")
        if query.exists { app.buttons["Close find"].firstMatch.tap() }
        if UIDevice.current.userInterfaceIdiom == .phone {
            app.navigationBars.buttons.firstMatch.tap()
            XCTAssertTrue(compose.waitForExistence(timeout: 6))
        } else {
            compose.tap()
            XCTAssertTrue(app.buttons["note.done"].firstMatch.waitForExistence(timeout: 8))
            XCTAssertNotEqual(file.label, name)
        }
        app.terminate()
        app.launch()
        XCTAssertTrue(compose.waitForExistence(timeout: 15))
        capture("Named blank note after relaunch")
        XCTAssertTrue(app.buttons["note." + name].firstMatch.exists)
    }

    @discardableResult
    private func startNote(size: String = "UICTContentSizeCategoryL") -> XCUIElement {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US",
                               "-UIPreferredContentSizeCategoryName", size]
        app.launch()
        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.wait(for: \.isHittable, toEqual: true, timeout: 20))
        compose.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        return compose
    }

    private func openReplace(size: String = "UICTContentSizeCategoryL") throws {
        startNote(size: size)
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
