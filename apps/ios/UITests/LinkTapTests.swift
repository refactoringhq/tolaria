import XCTest

@MainActor
final class LinkTapTests: XCTestCase {
    let app = XCUIApplication()

    func testFirstTapEditsAndLongPressOpensTheSameLink() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let editor = app.textViews["note-text"].firstMatch
        tap("library.compose")
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        editor.typeText("[Explore the editor](tolaria-editor.md)")
        let original = try XCTUnwrap(editor.value as? String)
        tap("note.done")
        let done = app.buttons["note.done"].firstMatch
        XCTAssertTrue(done.waitForNonExistence(timeout: 4))
        capture("Unfocused link")

        // Touch inside the first heading, beyond the leading inset and Markdown prefix.
        let link = editor.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 116, dy: 34))
        link.tap()
        let editing = done.waitForExistence(timeout: 4)
        capture("First tap")
        XCTAssertEqual(editor.value as? String, original)
        XCTAssertTrue(editing)
        try typeWithinLink(editor, original: original)
        done.tap()
        XCTAssertTrue(done.waitForNonExistence(timeout: 4))

        link.press(forDuration: 1)
        let menu = app.buttons["Edit link"].firstMatch
        let editable = menu.waitForExistence(timeout: 4)
        capture("Link actions")
        XCTAssertTrue(editable)
        tap("Open")
        let guide = NSPredicate(format: "value CONTAINS %@", "# Editor")
        let shown = XCTNSPredicateExpectation(predicate: guide, object: editor)
        XCTAssertEqual(XCTWaiter.wait(for: [shown], timeout: 6), .completed)
        capture("Destination")
    }

    func testFirstTapEditsTheTouchedHeadingBeforeTheBody() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        editor.typeText("Explore the editor\nBody text")
        let original = try snapshot(editor, name: "Original heading")
        tap("note.done")
        let done = app.buttons["note.done"].firstMatch
        XCTAssertTrue(done.waitForNonExistence(timeout: 4))
        let heading = editor.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 116, dy: 34))
        heading.tap()
        XCTAssertTrue(done.waitForExistence(timeout: 4))
        editor.typeText("7")
        capture("Typing inside heading")
        let updated = try snapshot(editor, name: "Heading text")
        let headingText = try XCTUnwrap(updated.split(separator: "\n").first)
        XCTAssertTrue(headingText.contains("7"))
        XCTAssertTrue(updated.contains("\nBody text"))
        XCTAssertEqual(updated.replacingOccurrences(of: "7", with: ""), original)
    }

    func testAlternatingFirstTapsEditOnlyTheTouchedParagraph() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_FOCUS_FIXTURE"] == "1",
                          "Requires a disposable Project brief note")
        continueAfterFailure = false
        app.launch()
        tap("note.Plain.md")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        let original = try XCTUnwrap(editor.value as? String)
        capture("Project brief")
        try checkInsertion(editor, original, line: 2, offset: CGVector(dx: 162, dy: 100))
        try checkInsertion(editor, original, line: 0, offset: CGVector(dx: 116, dy: 34))
        try checkInsertion(editor, original, line: 2, offset: CGVector(dx: 162, dy: 100))
        capture("Body restored")
    }

    private func checkInsertion(_ editor: XCUIElement, _ original: String, line: Int, offset: CGVector) throws {
        editor.coordinate(withNormalizedOffset: .zero).withOffset(offset).tap()
        let done = app.buttons["note.done"].firstMatch
        XCTAssertTrue(done.waitForExistence(timeout: 4))
        editor.typeText("7")
        let updated = try XCTUnwrap(editor.value as? String)
        let lines = updated.components(separatedBy: "\n")
        XCTAssertTrue(lines.indices.contains(line) && lines[line].contains("7"))
        XCTAssertEqual(updated.replacingOccurrences(of: "7", with: ""), original)
        capture(line == 0 ? "Editing title" : "Editing paragraph")
        tap("note.undo")
        XCTAssertEqual(editor.value as? String, original)
        done.tap()
        XCTAssertTrue(done.waitForNonExistence(timeout: 4))
    }

    func testReaderReturnsToTheSamePassageAfterFollowingALink() throws {
        try checkReturn(reading: true)
    }

    func testEditorReturnsToTheSamePassageAfterFollowingALink() throws {
        try checkReturn(reading: false)
    }

    private func checkReturn(reading: Bool) throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_LINK_HISTORY"] == "1",
                          "Requires a fresh disposable Launch meeting with linked stations")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("note.Work/Launch meeting.md")
        if reading {
            tap("note.more")
            tap("note.reader.toggle")
        }
        let viewport = reading ? app.scrollViews["note.reader"].firstMatch : app.textViews["note-text"].firstMatch
        XCTAssertTrue(viewport.waitForExistence(timeout: 7))
        let prefix = reading ? "note.reader.task." : "note.task."
        let buttons = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@", prefix))
        XCTAssertTrue(buttons.firstMatch.waitForExistence(timeout: 6))
        for _ in 0..<2 { viewport.swipeUp(velocity: .slow) }
        let frame = viewport.frame
        let visible = frame.insetBy(dx: 0, dy: 80)
        let task = try XCTUnwrap(buttons.allElementsBoundByIndex.first { visible.contains($0.frame) })
        let checkpoint = task.identifier
        let offset = task.frame.minY - frame.minY
        let label = task.label
        XCTAssertFalse(label.hasSuffix("Station 1"))
        print("Before link", label, checkpoint, offset, frame)
        capture("At the source passage")
        followLink(beside: task, reading: reading)
        let file = app.buttons["editor-filename-action"].firstMatch
        let opened = file.wait(for: \.label, toEqual: "Launch plan.md", timeout: 7)
        capture("Opened the project")
        XCTAssertTrue(opened)
        goBack()
        let returned = file.waitForExistence(timeout: 5)
            && file.wait(for: \.label, toEqual: "Launch meeting.md", timeout: 7)
        capture("Back from the project")
        XCTAssertTrue(returned)
        XCTAssertTrue(viewport.waitForExistence(timeout: 6))
        let restored = app.buttons[checkpoint].firstMatch
        XCTAssertTrue(restored.waitForExistence(timeout: 5))
        XCTAssertEqual(restored.label, label)
        let after = restored.frame.minY - viewport.frame.minY
        print("After Back", restored.label, after, viewport.frame)
        capture("Restored link position")
        XCTAssertEqual(after, offset, accuracy: 3)
        XCTAssertFalse(app.buttons["note.done"].firstMatch.exists)
    }

    func testBackPreservesAnEditAndForwardReopensTheLinkedNote() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_LINK_HISTORY"] == "1",
                          "Requires a fresh disposable Launch meeting with linked stations")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("note.Work/Launch meeting.md")
        let tasks = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'note.task.'"))
        let first = tasks.firstMatch
        XCTAssertTrue(first.waitForExistence(timeout: 7))
        XCTAssertFalse(first.isSelected)
        first.tap()
        XCTAssertTrue(first.isSelected)
        followLink(beside: tasks.element(boundBy: 1), reading: false)
        let file = app.buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(file.wait(for: \.label, toEqual: "Launch plan.md", timeout: 7))
        if UIDevice.current.userInterfaceIdiom == .phone {
            swipeFromEdge(to: 0.10)
            XCTAssertTrue(file.wait(for: \.label, toEqual: "Launch plan.md", timeout: 4))
            capture("Cancelled edge swipe")
            swipeFromEdge(to: 0.86)
        } else {
            goBack()
        }
        XCTAssertTrue(file.wait(for: \.label, toEqual: "Launch meeting.md", timeout: 8))
        XCTAssertTrue(first.waitForExistence(timeout: 5))
        XCTAssertTrue(first.isSelected)
        capture("Checked after Back")
        navigate("Go Forward")
        XCTAssertTrue(file.wait(for: \.label, toEqual: "Launch plan.md", timeout: 7))
        capture("Forward to project")
        XCUIDevice.shared.press(.home)
        app.terminate()
        app.launch()
        if UIDevice.current.userInterfaceIdiom == .pad {
            XCTAssertTrue(app.buttons["tablet.toggleList"].firstMatch.waitForExistence(timeout: 12))
        }
        tap("note.Work/Launch meeting.md")
        XCTAssertTrue(first.waitForExistence(timeout: 7))
        XCTAssertTrue(first.isSelected)
        capture("Checked after relaunch")
    }

    private func swipeFromEdge(to fraction: CGFloat) {
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.004, dy: 0.45))
        let end = app.coordinate(withNormalizedOffset: CGVector(dx: fraction, dy: 0.45))
        start.press(forDuration: 0.1, thenDragTo: end, withVelocity: 430, thenHoldForDuration: 0.3)
    }

    private func followLink(beside task: XCUIElement, reading: Bool) {
        let link = task.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
            .withOffset(CGVector(dx: 72, dy: 0))
        if reading {
            link.tap()
        } else {
            link.press(forDuration: 1)
            capture("Link commands")
            tap("Open")
        }
    }

    private func goBack() {
        if UIDevice.current.userInterfaceIdiom == .phone {
            app.navigationBars.buttons.firstMatch.tap()
        } else {
            navigate("Go Back")
        }
    }

    private func navigate(_ label: String) {
        let action = app.buttons[label].firstMatch
        if !action.exists || !action.isHittable {
            tap("note.more")
            tap("Navigation")
        }
        tap(label)
    }

    private func snapshot(_ editor: XCUIElement, name: String) throws -> String {
        let value = try XCTUnwrap(editor.value as? String)
        let text = XCTAttachment(string: value)
        text.name = name
        text.lifetime = .keepAlways
        add(text)
        return value
    }

    private func typeWithinLink(_ editor: XCUIElement, original: String) throws {
        editor.typeText("7")
        let updated = try snapshot(editor, name: "Link text")
        capture("Typing inside the link")
        XCTAssertNotNil(updated.range(of: #"\[[^\]]*7[^\]]*\]\(tolaria-editor\.md\)"#, options: .regularExpression))
        editor.typeText(XCUIKeyboardKey.delete.rawValue)
        XCTAssertEqual(editor.value as? String, original)
    }

    private func tap(_ id: String) {
        let button = app.buttons[id].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 12))
        button.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
