import XCTest

@MainActor
final class NoteMenuTests: XCTestCase {
    let app = XCUIApplication()

    func testNoteMenuShowsDeleteAndSeparatesFileActionsFromSharing() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let notes = NSPredicate(format: "identifier BEGINSWITH 'note.' AND identifier ENDSWITH '.md'")
        let row = app.buttons.matching(notes).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 20))
        row.tap()
        let more = app.buttons["note.more"].firstMatch
        XCTAssertTrue(more.waitForExistence(timeout: 6))
        more.tap()
        let remove = app.buttons["Move to Trash"].firstMatch
        XCTAssertTrue(remove.waitForExistence(timeout: 5))
        XCTAssertTrue(remove.isHittable)
        capture("Note actions")
        action("File").tap()
        XCTAssertTrue(action("Show in Files").waitForExistence(timeout: 5))
        capture("File actions")
        let away = app.coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0.91))
        away.tap()
        XCTAssertTrue(more.waitForExistence(timeout: 5))
        more.tap()
        let share = action("Share")
        XCTAssertTrue(share.waitForExistence(timeout: 5))
        share.tap()
        XCTAssertTrue(action("Export note as PDF").waitForExistence(timeout: 5))
        XCTAssertTrue(action("Share .md").exists)
        capture("Share actions")
    }

    func testFavoriteCanBeUndoneAndRedoneFromTheNoteAndSurvivesRelaunch() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        let title = "Harbor log " + String(UUID().uuidString.prefix(6))
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        editor.typeText(title)
        tap("note.done")
        let add = "Add to Favorites"
        let remove = "Remove from Favorites"
        let direct = visibleButton(add) != nil
        if !direct { tap("note.more") }
        tap(add)
        edit("Undo", expecting: remove, direct: direct)
        edit("Redo", expecting: add, direct: direct)
        if !direct { tap("note.more") }
        XCTAssertTrue(app.buttons[remove].firstMatch.waitForExistence(timeout: 6))
        app.terminate()
        app.launch()
        let row = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 15))
        row.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        XCTAssertTrue((editor.value as? String)?.contains(title) == true)
        if visibleButton(remove) == nil { tap("note.more") }
        XCTAssertTrue(app.buttons[remove].firstMatch.waitForExistence(timeout: 6))
        capture("Reopened favorite")
    }

    private func edit(_ command: String, expecting favorite: String, direct: Bool) {
        let control = app.buttons[favorite].firstMatch
        if direct { XCTAssertTrue(control.waitForExistence(timeout: 6)) }
        tap("note.more")
        if !direct { XCTAssertTrue(control.waitForExistence(timeout: 6)) }
        capture("Before " + command)
        tap("Edit")
        XCTAssertTrue(app.buttons[command].firstMatch.waitForExistence(timeout: 5))
        guard let item = visibleButton(command) else { return XCTFail("Missing " + command) }
        XCTAssertTrue(item.isEnabled)
        capture("Workspace " + command)
        item.tap()
    }

    private func visibleButton(_ name: String) -> XCUIElement? {
        let predicate = NSPredicate(format: "label == %@ OR identifier == %@", name, name)
        return app.buttons.matching(predicate).allElementsBoundByIndex.first(where: { $0.isHittable })
    }

    private func tap(_ name: String) {
        XCTAssertTrue(app.buttons[name].firstMatch.waitForExistence(timeout: 9), name)
        guard let control = visibleButton(name) else { return XCTFail("No visible button for \(name)") }
        control.tap()
    }

    private func action(_ label: String) -> XCUIElement {
        let titled = NSPredicate(format: "label == %@", label)
        return app.descendants(matching: .any).matching(titled).firstMatch
    }

    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
