import XCTest

@MainActor
final class EditorRotationTests: XCTestCase {
    let app = XCUIApplication()
    private var field: XCUIElement { app.textViews["note-text"].firstMatch }
    private var metadata: XCUIElement { app.buttons["note.metadata"].firstMatch }
    private var formatting: XCUIElement { app.buttons["Text formatting"].firstMatch }
    private var done: XCUIElement { app.buttons["note.done"].firstMatch }
    private var editorBar: XCUIElement {
        app.navigationBars.containing(.button, identifier: "note.more").firstMatch
    }

    func testLandscapeTypingAtLargestTextSize() throws {
        try checkRotation(size: "UICTContentSizeCategoryAccessibilityXXXL")
    }

    func testLandscapeTypingAtStandardTextSize() throws {
        try checkRotation(size: "UICTContentSizeCategoryL")
    }

    func testLandscapeMetadataOpensTheInspectorWhileTyping() throws {
        defer { XCUIDevice.shared.orientation = .portrait }
        let original = try startEditing(size: "UICTContentSizeCategoryL")
        XCTAssertTrue(metadata.wait(for: \.isHittable, toEqual: true, timeout: 5))
        capture("Metadata in landscape")
        metadata.tap()
        XCTAssertTrue(app.buttons["inspector.type"].firstMatch.waitForExistence(timeout: 7))
        capture("Properties from the toolbar")
        app.buttons["inspector.close"].firstMatch.tap()
        XCTAssertTrue(field.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCTAssertEqual(field.value as? String, original)
    }

    private func startEditing(size: String) throws -> String {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_LIBRARY_AUDIT"] == "1",
                          "Requires a meeting in the disposable Inbox and a software keyboard")
        continueAfterFailure = false
        let device = XCUIDevice.shared
        if app.state != .notRunning { app.terminate() }
        device.orientation = .portrait
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US",
                               "-UIPreferredContentSizeCategoryName", size]
        app.launch()
        let notes = NSPredicate(format: "identifier BEGINSWITH 'note.' AND label CONTAINS %@", "Launch meeting")
        let meeting = app.buttons.matching(notes).firstMatch
        XCTAssertTrue(meeting.wait(for: \.isHittable, toEqual: true, timeout: 15))
        meeting.tap()
        XCTAssertTrue(field.waitForExistence(timeout: 7))
        let original = try XCTUnwrap(field.value as? String)
        capture("Portrait note")
        let task = app.buttons["Invite the design team"].firstMatch
        if size == "UICTContentSizeCategoryL" {
            XCTAssertTrue(task.waitForExistence(timeout: 5))
            task.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
                .withOffset(CGVector(dx: 90, dy: 0)).tap()
        } else {
            field.coordinate(withNormalizedOffset: CGVector(dx: 0.45, dy: 0.45)).tap()
        }
        let tip = NSPredicate(format: "label CONTAINS %@", "sliding your finger across the letters")
        if app.staticTexts.matching(tip).firstMatch.waitForExistence(timeout: 3) {
            app.buttons["Continue"].firstMatch.tap()
        }
        XCTAssertTrue(formatting.wait(for: \.isHittable, toEqual: true, timeout: 7))
        capture("Portrait editing")
        device.orientation = .landscapeLeft
        return original
    }

    private func checkRotation(size: String) throws {
        defer { XCUIDevice.shared.orientation = .portrait }
        let original = try startEditing(size: size)
        let task = app.buttons["Invite the design team"].firstMatch
        try verifyLandscape(original, task: size == "UICTContentSizeCategoryL" ? task : nil)
        done.tap()
        XCTAssertTrue(formatting.waitForNonExistence(timeout: 6))
        XCTAssertTrue(metadata.wait(for: \.isHittable, toEqual: true, timeout: 5))
        capture("Landscape restored")
        XCTAssertTrue(editorBar.exists)
        XCTAssertGreaterThanOrEqual(metadata.frame.minY, editorBar.frame.maxY - 1)
        XCTAssertLessThanOrEqual(metadata.frame.maxY, field.frame.minY + 1)
        XCTAssertEqual(field.value as? String, original)
    }

    private func verifyLandscape(_ original: String, task: XCUIElement?) throws {
        XCTAssertGreaterThan(app.frame.width, app.frame.height)
        XCTAssertTrue(done.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCTAssertTrue(formatting.wait(for: \.isHittable, toEqual: true, timeout: 6))
        let keys = app.keyboards.firstMatch
        XCTAssertTrue(keys.exists)
        capture("Landscape editing")
        let visible = field.frame.intersection(app.frame)
        let bottom = min(formatting.frame.minY, keys.frame.minY)
        XCTAssertTrue(editorBar.exists)
        let top = editorBar.frame.maxY
        print("Landscape editor", visible, "toolbar top", bottom, "metadata", metadata.frame)
        XCTAssertGreaterThanOrEqual(visible.height, min(76, bottom - top - 4),
                                    "Leave room for the enlarged insertion line above the formatting tools")
        XCTAssertLessThanOrEqual(visible.maxY, bottom + 1)
        XCTAssertGreaterThanOrEqual(visible.minY, top - 1)
        verifyMetadata(above: visible.minY, toolbar: top, bottom: bottom, largeText: task == nil)
        if let task {
            XCTAssertTrue(task.wait(for: \.isHittable, toEqual: true, timeout: 3),
                          "Keep the task at the insertion point visible before the next keystroke")
        }
        app.typeText("z")
        let updated = try XCTUnwrap(field.value as? String)
        XCTAssertEqual(updated.utf16.count, original.utf16.count + 1)
        capture("Typed in landscape")
        let undo = app.buttons["note.undo"].firstMatch
        if !undo.isHittable { app.buttons["note.more"].firstMatch.tap() }
        XCTAssertTrue(undo.wait(for: \.isHittable, toEqual: true, timeout: 5))
        capture("Undo action")
        undo.tap()
        waitForOriginal(original)
        verifyKeyboardUndo(original)
    }

    private func verifyMetadata(above text: CGFloat, toolbar top: CGFloat, bottom: CGFloat, largeText: Bool) {
        if largeText && bottom - top < 220 {
            // The accessibility summary and timestamp need three lines even when the button compresses.
            XCTAssertLessThanOrEqual(metadata.frame.maxY, top + 1,
                                     "Keep large metadata inside the toolbar when the row would overlap the text")
        }
        XCTAssertTrue(metadata.isHittable)
        XCTAssertTrue(metadata.label.contains("Meeting"))
        XCTAssertLessThanOrEqual(metadata.frame.maxY, text + 1)
    }

    private func verifyKeyboardUndo(_ original: String) {
        field.typeKey("q", modifierFlags: [])
        let changed = field.value as? String
        XCTAssertEqual(changed?.utf16.count, original.utf16.count + 1)
        field.typeKey("z", modifierFlags: .command)
        waitForOriginal(original)
        capture("Keyboard undo")
    }

    private func waitForOriginal(_ original: String) {
        let match = NSPredicate(format: "value == %@", original)
        let restored = XCTNSPredicateExpectation(predicate: match, object: field)
        XCTAssertEqual(XCTWaiter.wait(for: [restored], timeout: 4), .completed)
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
