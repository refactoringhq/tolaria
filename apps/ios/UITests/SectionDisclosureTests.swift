import XCTest

@MainActor
final class SectionDisclosureTests: XCTestCase {
    let app = XCUIApplication()
    private var first: XCUIElement { app.buttons["note.section.0"].firstMatch }
    private var next: XCUIElement { app.buttons["note.section.1"].firstMatch }
    private var task: XCUIElement { app.buttons["Invite the design team"].firstMatch }
    private var field: XCUIElement { app.textViews["note-text"].firstMatch }
    private var done: XCUIElement { app.buttons["note.done"].firstMatch }

    override func setUpWithError() throws {
        continueAfterFailure = false
        guard let tag = ProcessInfo.processInfo.environment["TOLARIA_SECTION_FIXTURE"] else {
            throw XCTSkip("Requires a disposable Launch meeting note")
        }
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let row = app.buttons["note.Launch meeting \(tag).md"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 20))
        row.tap()
        XCTAssertTrue(field.waitForExistence(timeout: 8))
        capture("Meeting open")
        XCTAssertTrue(first.waitForExistence(timeout: 4))
        XCTAssertTrue(task.exists && next.exists)
    }

    func testCollapsePreservesMarkdownAndMovesTheFollowingSection() throws {
        let text = try XCTUnwrap(field.value as? String)
        let baseline = next.frame.minY
        let taskOrigin = task.frame.minY
        XCTAssertEqual(first.label, "Next steps")
        XCTAssertEqual(first.frame.height, 44, accuracy: 0.01)
        first.tap()
        XCTAssertTrue(task.waitForNonExistence(timeout: 4))
        capture("First section collapsed")
        XCTAssertLessThan(next.frame.minY, baseline - 60)
        XCTAssertTrue(app.buttons["Send the summary"].firstMatch.isHittable)
        XCTAssertFalse(done.exists)
        XCTAssertEqual(field.value as? String, text)
        first.tap()
        XCTAssertTrue(task.waitForExistence(timeout: 4))
        capture("Section reopened")
        XCTAssertEqual(next.frame.minY, baseline, accuracy: 2)
        XCTAssertEqual(task.frame.minY, taskOrigin, accuracy: 2)
        XCTAssertEqual(field.value as? String, text)
    }

    func testEditingRevealsAllTextAndKeepsTheTappedHeadingAndUndo() throws {
        let original = try XCTUnwrap(field.value as? String)
        first.tap()
        XCTAssertTrue(task.waitForNonExistence(timeout: 4))
        tapNextHeading()
        XCTAssertTrue(done.waitForExistence(timeout: 5))
        XCTAssertTrue(first.waitForNonExistence(timeout: 3))
        field.typeText("7")
        capture("Typing after collapse")
        let updated = try XCTUnwrap(field.value as? String)
        let heading = try XCTUnwrap(updated.split(separator: "\n").first { $0.contains("7") })
        XCTAssertEqual(heading.replacingOccurrences(of: "7", with: ""), "## Decisions")
        XCTAssertEqual(updated.replacingOccurrences(of: "7", with: ""), original)
        tap("note.undo")
        XCTAssertEqual(field.value as? String, original)
        done.tap()
        XCTAssertTrue(first.waitForExistence(timeout: 4))
        XCTAssertTrue(task.waitForNonExistence(timeout: 3))
        capture("After Undo and Done")
    }

    func testHardwareUndoAfterOpeningAFoldedDocument() throws {
        try keyboardUndo { field.typeKey("q", modifierFlags: []) }
    }

    func testKeyboardUndoAfterTypingWithTheSoftwareKeyboard() throws {
        try keyboardUndo {
            // Establish the external keyboard before mixing touch input and shortcuts.
            field.typeKey(.leftArrow, modifierFlags: [])
            let key = app.keyboards.firstMatch.keys["q"].firstMatch
            XCTAssertTrue(key.waitForExistence(timeout: 3))
            key.tap()
        }
    }

    func testKeyboardUndoAfterSynthesizedInput() throws {
        try keyboardUndo {
            field.typeKey(.leftArrow, modifierFlags: [])
            field.typeText("7")
        }
    }

    private func keyboardUndo(type: () -> Void) throws {
        let original = try XCTUnwrap(field.value as? String)
        first.tap()
        XCTAssertTrue(task.waitForNonExistence(timeout: 4))
        tapNextHeading()
        XCTAssertTrue(done.waitForExistence(timeout: 5))
        type()
        let changed = try XCTUnwrap(field.value as? String)
        XCTAssertNotEqual(changed, original)
        pressHistoryKey(.command, expecting: original)
        capture("Keyboard Undo")
        pressHistoryKey([.command, .shift], expecting: changed)
        pressHistoryKey(.command, expecting: original)
        done.tap()
        XCTAssertTrue(first.waitForExistence(timeout: 4))
    }

    private func pressHistoryKey(_ flags: XCUIElement.KeyModifierFlags, expecting text: String) {
        field.typeKey("z", modifierFlags: flags)
        let match = NSPredicate(format: "value == %@", text)
        let restored = XCTNSPredicateExpectation(predicate: match, object: field)
        XCTAssertEqual(XCTWaiter.wait(for: [restored], timeout: 4), .completed, field.value as? String ?? "")
    }

    private func tapNextHeading() {
        let line = next.frame.midY - field.frame.minY
        field.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 65, dy: line)).tap()
    }

    func testReadingViewCanHideAndRestoreASection() {
        tap("note.more")
        tap("note.reader.toggle")
        let disclosure = app.buttons["note.reader.section.2"].firstMatch
        XCTAssertTrue(disclosure.waitForExistence(timeout: 4))
        let check = app.buttons["note.reader.task.4"].firstMatch
        XCTAssertTrue(check.exists)
        disclosure.tap()
        XCTAssertTrue(check.waitForNonExistence(timeout: 4))
        capture("Reader collapsed")
        XCTAssertTrue(app.buttons["note.reader.task.12"].firstMatch.isHittable)
        disclosure.tap()
        XCTAssertTrue(check.waitForExistence(timeout: 4))
        capture("Reader expanded")
    }

    func testRawModeAndFindCanShowTheHiddenText() throws {
        let text = try XCTUnwrap(field.value as? String)
        first.tap()
        XCTAssertTrue(task.waitForNonExistence(timeout: 4))
        tap("note.more")
        tap("Open the raw editor")
        XCTAssertTrue(first.waitForNonExistence(timeout: 4))
        XCTAssertEqual(field.value as? String, text)
        capture("Raw Markdown")
        tap("note.more")
        tap("Return to the editor")
        XCTAssertTrue(first.waitForExistence(timeout: 4))
        if task.exists { first.tap() }
        XCTAssertTrue(task.waitForNonExistence(timeout: 4))
        tap("note.more")
        tap("Replace in Note")
        let query = app.textFields["note.find.query"].firstMatch
        XCTAssertTrue(query.waitForExistence(timeout: 5))
        query.tap()
        query.typeText("review")
        XCTAssertTrue(task.waitForExistence(timeout: 4))
        capture("Find revealed the hidden section")
        XCTAssertEqual(field.value as? String, text)
    }

    private func tap(_ id: String) {
        let matches = app.buttons.matching(NSPredicate(format: "identifier == %@ OR label == %@", id, id))
        XCTAssertTrue(matches.firstMatch.waitForExistence(timeout: 5), id)
        guard let button = matches.allElementsBoundByIndex.first(where: { $0.isHittable }) else {
            return XCTFail("No visible action for " + id)
        }
        button.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
