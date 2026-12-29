import XCTest

@MainActor
final class InspectorOverviewTests: XCTestCase {
    private let app = XCUIApplication()

    func testOverviewKeepsTypeStatusAndFolderTogetherAndCancelsTheMove() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let notes = NSPredicate(format: "identifier BEGINSWITH 'note.' AND identifier ENDSWITH[c] '.md'")
        let first = app.buttons.matching(notes).firstMatch
        XCTAssertTrue(first.waitForExistence(timeout: 15))
        let path = String(first.identifier.dropFirst("note.".count))
        first.tap()
        let text = app.textViews["note-text"].firstMatch
        XCTAssertTrue(text.waitForExistence(timeout: 6))
        let before = text.value as? String
        app.buttons["note.properties"].firstMatch.tap()
        let close = app.buttons["inspector.close"].firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 5))
        capture("Properties at rest")
        let folder = app.buttons["inspector.folder"].firstMatch
        XCTAssertTrue(folder.waitForExistence(timeout: 3))
        let type = app.buttons["inspector.type"].firstMatch
        let status = app.buttons.matching(NSPredicate(
            format: "identifier IN %@", ["inspector.edit.status", "inspector.suggest.status"]
        ))
        XCTAssertEqual(status.count, 1)
        XCTAssertTrue(type.isHittable && status.firstMatch.isHittable && folder.isHittable)
        XCTAssertLessThan(type.frame.midY, status.firstMatch.frame.midY)
        XCTAssertLessThan(status.firstMatch.frame.midY, folder.frame.midY)
        let parent = (path as NSString).deletingLastPathComponent
        if !parent.isEmpty { XCTAssertEqual(folder.value as? String, parent) }
        checkToolbar(close)
        folder.tap()
        let root = app.buttons["move.destination."].firstMatch
        XCTAssertTrue(root.waitForExistence(timeout: 5))
        XCTAssertTrue(folder.isHittable)
        XCTAssertLessThan(folder.frame.midY, root.frame.midY)
        XCTAssertTrue(close.isHittable)
        capture("Folder picker")
        folder.tap()
        XCTAssertTrue(root.waitForNonExistence(timeout: 5))
        XCTAssertTrue(folder.wait(for: \.isHittable, toEqual: true, timeout: 5))
        close.tap()
        XCTAssertTrue(text.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCTAssertEqual(text.value as? String, before)
    }

    func testStatusSuggestsTypeValuesFirstAndRetainsCustomEditing() throws {
        try openMeeting()
        let status = "inspector.edit.status"
        tap(status)
        let current = button("inspector.status.In progress")
        let inline = current.waitForExistence(timeout: 4)
        capture("Status choices")
        XCTAssertTrue(inline)
        XCTAssertTrue(current.isSelected)
        XCTAssertTrue(button("inspector.status.Draft").isHittable)
        let done = button("inspector.status.Done")
        XCTAssertTrue(done.isHittable)
        checkTapHeight(done)
        XCTAssertTrue(button("inspector.status.Awaiting review").exists)
        XCTAssertFalse(button("inspector.status.DONE").exists)
        tap("inspector.customStatus")
        XCTAssertTrue(button("inspector.save").waitForExistence(timeout: 5))
        capture("Custom status editor")
        tap("Cancel")
        XCTAssertEqual(button(status).value as? String, "In progress")
        tap(status)
        tap("inspector.status.Done")
        XCTAssertTrue(done.waitForNonExistence(timeout: 5))
        XCTAssertEqual(button(status).value as? String, "Done")
        capture("Completed status")
        saveAndReopen()
        XCTAssertEqual(button(status).value as? String, "Done")
        tap(status)
        XCTAssertTrue(done.waitForExistence(timeout: 4))
        XCTAssertTrue(done.isSelected)
        capture("Status after restart")
    }

    func testTypeShowsVaultChoicesAndKeepsPropertiesOpen() throws {
        try openMeeting()
        let close = button("inspector.close")
        let top = close.frame.midY
        let status = try XCTUnwrap(button("inspector.edit.status").value as? String)
        tap("inspector.type")
        let meeting = button("inspector.type.Meeting")
        let inline = meeting.waitForExistence(timeout: 4)
        capture("Type choices")
        XCTAssertTrue(inline)
        XCTAssertTrue(meeting.isSelected)
        checkTapHeight(meeting)
        tap("inspector.type")
        XCTAssertTrue(meeting.waitForNonExistence(timeout: 4))
        tap("inspector.folder")
        XCTAssertTrue(button("move.destination.Work").waitForExistence(timeout: 5))
        tap("inspector.type")
        XCTAssertTrue(button("move.destination.Work").waitForNonExistence(timeout: 5))
        tap("inspector.type.Idea")
        let changed = NSPredicate(format: "identifier == 'inspector.type' AND value == 'Idea'")
        XCTAssertTrue(app.buttons.matching(changed).firstMatch.waitForExistence(timeout: 7))
        XCTAssertTrue(meeting.waitForNonExistence(timeout: 4))
        XCTAssertEqual(close.frame.midY, top, accuracy: 3)
        XCTAssertEqual(button("inspector.edit.status").value as? String, status)
        capture("Updated type")
        saveAndReopen()
        XCTAssertEqual(button("inspector.type").value as? String, "Idea")
        XCTAssertEqual(button("inspector.edit.status").value as? String, status)
        capture("Type after restart")
    }

    func testCustomStatusEditorKeepsTypeValuesSeparateAndCancelLeavesTheNoteIntact() throws {
        try openMeeting()
        tap("inspector.edit.status")
        tap("inspector.customStatus")
        XCTAssertTrue(button("inspector.save").waitForExistence(timeout: 5))
        capture("Full editor suggestions")
        XCTAssertFalse(button("Draft, In progress, Done").exists)
        tap("Draft")
        let input = app.descendants(matching: .any)["inspector.value"].firstMatch
        XCTAssertEqual(input.value as? String, "Draft")
        tap("Cancel")
        XCTAssertEqual(button("inspector.edit.status").value as? String, "In progress")
        tap("inspector.edit.status")
        tap("inspector.status.In progress")
        XCTAssertTrue(button("inspector.status.Draft").waitForNonExistence(timeout: 4))
        tap("inspector.close")
        app.terminate()
        inspectMeeting()
        XCTAssertEqual(button("inspector.edit.status").value as? String, "In progress")
        capture("Unchanged after restart")
    }

    func testLargeTextStacksChoicesWithoutClippingTheControls() throws {
        try openMeeting(largeText: true)
        if UIDevice.current.userInterfaceIdiom == .phone { checkSheetSizes() }
        tap("inspector.edit.status")
        let current = button("inspector.status.In progress")
        let draft = button("inspector.status.Draft")
        XCTAssertTrue(draft.waitForExistence(timeout: 5))
        capture("Status with larger text")
        let field = button("inspector.edit.status")
        XCTAssertEqual(field.value as? String, "In progress")
        print("Large-text field frames", field.frame, button("inspector.type").frame)
        if UIDevice.current.userInterfaceIdiom == .pad && app.frame.width >= 820 {
            XCTAssertGreaterThanOrEqual(field.frame.width, 300)
            let metadata = button("note.metadata")
            XCTAssertTrue(metadata.isHittable)
            print("Large-text metadata frame", metadata.frame)
            XCTAssertGreaterThan(metadata.frame.height, 48)
        }
        XCTAssertGreaterThanOrEqual(field.frame.height, 74)
        XCTAssertGreaterThanOrEqual(button("inspector.type").frame.height, 74)
        XCTAssertTrue(current.isSelected)
        XCTAssertLessThanOrEqual(current.frame.maxY, draft.frame.minY)
        XCTAssertTrue(current.isHittable && draft.isHittable)
        tap("inspector.type")
        let book = button("inspector.type.Book")
        let essay = button("inspector.type.Essay")
        XCTAssertTrue(essay.waitForExistence(timeout: 5))
        capture("Types with larger text")
        XCTAssertTrue(current.waitForNonExistence(timeout: 4))
        XCTAssertLessThanOrEqual(book.frame.maxY, essay.frame.minY)
        XCTAssertTrue(book.isHittable && essay.isHittable)
        checkTapHeight(book)
        tap("inspector.close")
    }

    private func checkTapHeight(_ control: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
        // XCTest can return 43.99999999999997 for a 44-point row. Compare its edges on the pixel grid.
        let frame = control.frame
        let scale = XCUIScreen.main.screenshot().image.scale
        let pixels = (frame.maxY * scale).rounded() - (frame.minY * scale).rounded()
        XCTAssertGreaterThanOrEqual(pixels, 44 * scale, file: file, line: line)
    }

    private func checkSheetSizes() {
        let resize = button("inspector.resize")
        XCTAssertTrue(resize.wait(for: \.label, toEqual: "Collapse properties", timeout: 5))
        resize.tap()
        XCTAssertTrue(resize.wait(for: \.label, toEqual: "Expand properties", timeout: 5))
        resize.tap()
        XCTAssertTrue(resize.wait(for: \.label, toEqual: "Collapse properties", timeout: 5))
    }

    private func openMeeting(largeText: Bool = false) throws {
        continueAfterFailure = false
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_INSPECTOR_CHOICES"] == "1",
                          "Requires a disposable Personal vault with Launch meeting and sample statuses")
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        if largeText {
            app.launchArguments += ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityL"]
        }
        inspectMeeting()
        capture("Meeting overview")
    }

    private func inspectMeeting() {
        app.launch()
        tap("note.Work/Launch meeting.md")
        XCTAssertTrue(app.textViews["note-text"].firstMatch.waitForExistence(timeout: 6))
        tap("note.properties")
        XCTAssertTrue(button("inspector.type").waitForExistence(timeout: 6))
    }

    private func saveAndReopen() {
        tap("inspector.close")
        let body = app.textViews["note-text"].firstMatch
        XCTAssertTrue(body.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCUIDevice.shared.press(.home)
        XCTAssertTrue(app.wait(for: .runningBackground, timeout: 6))
        app.terminate()
        inspectMeeting()
    }

    private func button(_ id: String) -> XCUIElement {
        app.buttons[id].firstMatch
    }

    private func tap(_ id: String) {
        let control = button(id)
        XCTAssertTrue(control.waitForExistence(timeout: 7), id)
        control.tap()
    }

    private func checkToolbar(_ close: XCUIElement) {
        if UIDevice.current.userInterfaceIdiom == .pad {
            XCTAssertLessThan(close.frame.midX, app.buttons["inspector.add"].firstMatch.frame.midX)
            return
        }
        let resize = app.buttons["inspector.resize"].firstMatch
        XCTAssertTrue(resize.isHittable)
        XCTAssertLessThan(close.frame.midX, resize.frame.midX)
        let center = app.frame.height * 0.3
        resize.tap()
        XCTAssertTrue(resize.wait(for: \.label, toEqual: "Collapse properties", timeout: 5))
        XCTAssertLessThan(close.frame.midY, center)
        capture("Expanded Properties")
        resize.tap()
        XCTAssertTrue(resize.wait(for: \.label, toEqual: "Expand properties", timeout: 5))
        XCTAssertGreaterThan(close.frame.midY, center)
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
