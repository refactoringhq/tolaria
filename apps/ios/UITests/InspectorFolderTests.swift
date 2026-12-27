import XCTest

@MainActor
final class InspectorFolderTests: XCTestCase {
    let app = XCUIApplication()

    func testMovingTheInspectedNoteSurvivesRelaunch() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let current = app.buttons["note.Filing check.md"].firstMatch
        try XCTSkipUnless(current.waitForExistence(timeout: 12), "Requires the disposable Filing check fixture")
        current.tap()
        let text = app.textViews["note-text"].firstMatch
        XCTAssertTrue(text.waitForExistence(timeout: 6))
        let original = try XCTUnwrap(text.value as? String)
        XCTAssertTrue(original.contains("Keep the body unchanged."))
        let top = openProperties(expanded: true)
        capture("Move the open note")
        checkNumberedFolders()
        tap("move.destination.Filed")
        XCTAssertTrue(app.buttons["move.destination."].firstMatch.waitForNonExistence(timeout: 8))
        let folder = app.buttons["inspector.folder"].firstMatch
        verifyHeight(top)
        if folder.exists && folder.isHittable {
            XCTAssertEqual(folder.value as? String, "Filed")
            tap("inspector.close")
        }
        XCTAssertTrue(text.waitForExistence(timeout: 6))
        XCTAssertEqual(text.value as? String, original)
        capture("After moving")
        app.terminate()
        app.launch()
        tap("note.Filed/Filing check.md")
        XCTAssertTrue(text.waitForExistence(timeout: 6))
        XCTAssertEqual(text.value as? String, original)
        tap("note.properties")
        XCTAssertTrue(folder.waitForExistence(timeout: 6))
        XCTAssertEqual(folder.value as? String, "Filed")
        capture("New location after restarting")
    }

    func testMovingLinkedNoteRewritesOnlyLiveTargetsAcrossRelaunch() throws {
        try openLinkedNote()
        let original = try XCTUnwrap(app.textViews["note-text"].firstMatch.value as? String)
        let top = openProperties(expanded: false)
        capture("Destinations in Properties")
        let current = app.buttons["move.destination."].firstMatch
        XCTAssertTrue(current.waitForExistence(timeout: 4))
        XCTAssertTrue(current.isSelected)
        XCTAssertFalse(current.isEnabled)
        checkCollision()
        let field = app.textViews["note-text"].firstMatch
        tap("move.destination.Filed")
        let folder = app.buttons["inspector.folder"].firstMatch
        XCTAssertTrue(current.waitForNonExistence(timeout: 8))
        XCTAssertTrue(folder.waitForExistence(timeout: 6))
        XCTAssertEqual(folder.value as? String, "Filed")
        capture("Updated folder")
        verifyHeight(top)
        tap("inspector.close")
        let revised = original.replacingOccurrences(of: "(Guide%20book.md#", with: "(../Guide%20book.md#")
            .replacingOccurrences(of: "[[./Guide book", with: "[[../Guide book")
            .replacingOccurrences(of: "(lake.png)", with: "(../lake.png)")
        XCTAssertNotEqual(revised, original)
        XCTAssertEqual(field.value as? String, revised)
        app.terminate()
        app.launch()
        tap("note.Filed/Filing check.md")
        XCTAssertTrue(field.waitForExistence(timeout: 7))
        XCTAssertEqual(field.value as? String, revised)
        capture("Moved note reopened")
        openBacklink()
    }

    func testFileMenuIdentifiesOccupiedFolderAndCancelKeepsTheOriginal() throws {
        try openLinkedNote()
        tap("note.more")
        tap("File")
        tap("Move Note to Folder…")
        capture("Destinations from File")
        checkCollision()
        tap("Cancel")
        app.terminate()
        app.launch()
        tap("note.Filing check.md")
        capture("Unmoved after cancellation")
    }

    func testRetryInPropertiesMovesOnceAfterAnInterruptedWrite() throws {
        app.launchEnvironment["TOLARIA_FAIL_FIRST_FLAG_WRITE"] = "1"
        try openLinkedNote()
        let top = openProperties(expanded: false)
        tap("move.destination.Filed")
        let retry = app.alerts.buttons["Retry"].firstMatch
        let offered = retry.waitForExistence(timeout: 7)
        capture("Move interrupted before writing")
        XCTAssertTrue(offered)
        retry.tap()
        let current = app.buttons["move.destination."].firstMatch
        XCTAssertTrue(current.waitForNonExistence(timeout: 8))
        let folder = app.buttons["inspector.folder"].firstMatch
        XCTAssertTrue(folder.waitForExistence(timeout: 7))
        XCTAssertEqual(folder.value as? String, "Filed")
        capture("Filed after one retry")
        verifyHeight(top)
        app.terminate()
        app.launchEnvironment.removeValue(forKey: "TOLARIA_FAIL_FIRST_FLAG_WRITE")
        app.launch()
        tap("note.Filed/Filing check.md")
        XCTAssertTrue(app.textViews["note-text"].firstMatch.waitForExistence(timeout: 7))
        openBacklink()
    }

    func testUndoInPropertiesRestoresBothDirectionsAndTheSheet() throws {
        try openLinkedNote()
        let field = app.textViews["note-text"].firstMatch
        let text = try XCTUnwrap(field.value as? String)
        let top = openProperties(expanded: false)
        tap("move.destination.Filed")
        let undo = app.buttons["workspace.undo"].firstMatch
        XCTAssertTrue(undo.waitForExistence(timeout: 7))
        let folder = app.buttons["inspector.folder"].firstMatch
        XCTAssertEqual(folder.value as? String, "Filed")
        undo.tap()
        let restored = NSPredicate(format: "identifier == 'inspector.folder' AND value == 'Personal'")
        XCTAssertTrue(app.buttons.matching(restored).firstMatch.waitForExistence(timeout: 7))
        verifyHeight(top)
        capture("Original folder after Undo")
        tap("inspector.close")
        XCTAssertEqual(field.value as? String, text)
        app.terminate()
        app.launch()
        tap("note.Filing check.md")
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        XCTAssertEqual(field.value as? String, text)
        capture("Restored note after restarting")
    }

    private func openProperties(expanded: Bool) -> CGFloat {
        tap("note.properties")
        if expanded && UIDevice.current.userInterfaceIdiom == .phone {
            tap("inspector.resize")
            let resize = app.buttons["inspector.resize"].firstMatch
            XCTAssertTrue(resize.wait(for: \.label, toEqual: "Collapse properties", timeout: 5))
        }
        tap("inspector.folder")
        return app.buttons["inspector.close"].firstMatch.frame.midY
    }

    private func verifyHeight(_ original: CGFloat) {
        let current = app.buttons["inspector.close"].firstMatch.frame.midY
        print("Properties close button before and after the move", original, current)
        XCTAssertEqual(current, original, accuracy: 3)
    }

    private func openLinkedNote() throws {
        continueAfterFailure = false
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_MOVE_LINKS"] == "1",
                          "Requires the disposable linked Filing check fixture")
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("note.Filing check.md")
        XCTAssertTrue(app.textViews["note-text"].firstMatch.waitForExistence(timeout: 7))
        capture("Original note")
    }

    private func checkNumberedFolders() {
        guard ProcessInfo.processInfo.environment["TOLARIA_MOVE_LINKS"] == "1" else { return }
        let match = NSPredicate(format: "identifier BEGINSWITH 'move.destination.Writing '")
        let rows = app.buttons.matching(match)
        let count = UIDevice.current.userInterfaceIdiom == .phone ? 2 : 3
        let names = rows.allElementsBoundByIndex.prefix(count).map(\.label)
        XCTAssertEqual(names, (1...count).map { "Writing \($0)" })
    }

    private func checkCollision() {
        let blocked = app.buttons["move.destination.Taken"].firstMatch
        XCTAssertTrue(blocked.waitForExistence(timeout: 4))
        XCTAssertFalse(blocked.isEnabled)
        XCTAssertFalse(blocked.isSelected)
        XCTAssertTrue(blocked.label.contains("An item with this name already exists."))
        let available = app.buttons["move.destination.Filed"].firstMatch
        XCTAssertTrue(available.isEnabled)
        XCTAssertGreaterThanOrEqual(available.frame.height, 44)
    }

    private func openBacklink() {
        tap("note.properties")
        let expand = app.buttons["inspector.resize"].firstMatch
        if expand.exists && expand.label == "Expand properties" { expand.tap() }
        tap("inspector.backlink.Guide book.md")
        let field = app.textViews["note-text"].firstMatch
        let title = app.buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(title.wait(for: \.label, toEqual: "Guide book.md", timeout: 6))
        let text = field.value as? String ?? ""
        XCTAssertTrue(text.contains("[Read](Filed/Filing%20check.md#Context"))
        XCTAssertTrue(text.contains("[[./Filed/Filing check.md#Context|Plan]]"))
        XCTAssertTrue(text.contains("\u{60}[sample](Filing%20check.md)\u{60}"))
        capture("Rewritten incoming links")
    }

    private func tap(_ id: String) {
        let control = app.buttons[id].firstMatch
        XCTAssertTrue(control.waitForExistence(timeout: 7), id)
        control.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
