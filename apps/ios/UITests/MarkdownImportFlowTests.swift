import XCTest

@MainActor
final class MarkdownImportFlowTests: XCTestCase {
    private let app = XCUIApplication()

    func testSystemPickerCancelReturnsToReviewStart() {
        launch()
        tap("import.choose")
        let cancel = app.buttons["Cancel"].firstMatch
        XCTAssertTrue(cancel.waitForExistence(timeout: 10))
        cancel.tap()
        XCTAssertTrue(button("import.choose").wait(for: \.isHittable, toEqual: true, timeout: 8))
        XCTAssertFalse(button("import.review").exists)
    }

    func testConflictSelectionRetryOpensOneCopyAndUndoRestoresOriginal() throws {
        #if targetEnvironment(simulator)
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_IMPORT_FIXTURE"] == "1")
        app.launchEnvironment["TOLARIA_IMPORT_FIXTURE"] = "1"
        launch()
        tap("import.choose")
        let first = button("import.item.0")
        XCTAssertTrue(first.waitForExistence(timeout: 8))
        XCTAssertTrue(first.label.contains("Kitchen garden (2).md"), first.label)
        capture("Original protected with a numbered copy")
        tap("import.item.1")
        tap("import.item.0")
        XCTAssertFalse(button("import.review").isEnabled)
        tap("import.item.0")
        tap("import.review")
        XCTAssertTrue(app.staticTexts["Kitchen garden (2).md"].firstMatch.waitForExistence(timeout: 5))
        XCTAssertFalse(app.staticTexts["Launch meeting.md"].firstMatch.exists)
        capture("Review the selected note")
        tap("import.edit")
        XCTAssertFalse(button("import.item.1").isSelected)
        tap("import.review")
        tap("import.commit")
        XCTAssertTrue(button("import.retry").waitForExistence(timeout: 10))
        XCTAssertFalse(button("import.commit").exists)
        XCTAssertFalse(button("import.choose").exists)
        XCTAssertFalse(button("import.edit").exists)
        capture("Recover a published import")
        tap("import.retry")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 10))
        XCTAssertTrue((editor.value as? String)?.contains("Mint and basil.") == true)
        tap("workspace.undo")
        XCTAssertTrue(button("note.Kitchen garden.md").waitForExistence(timeout: 10))
        XCTAssertFalse(button("note.Kitchen garden (2).md").exists)
        XCTAssertFalse(button("note.Kitchen garden (3).md").exists)
        XCTAssertFalse(button("note.Launch meeting.md").exists)
        capture("Undo leaves the original alone")
        #else
        throw XCTSkip("Requires a disposable simulator vault")
        #endif
    }

    private func launch() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_WELCOME_TOUR"] = "0"
        app.launch()
        XCTAssertTrue(button("library.more").waitForExistence(timeout: 20))
        app.showVaultSidebar()
        tap("sidebar.settings")
        tap("settings.import")
        capture("Import Markdown")
    }

    private func button(_ id: String) -> XCUIElement { app.buttons[id].firstMatch }

    private func tap(_ id: String) {
        let control = button(id)
        XCTAssertTrue(control.wait(for: \.isHittable, toEqual: true, timeout: 10), id)
        control.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
