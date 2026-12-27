import XCTest

/// The host stages a published, interrupted write to Work/Brief.md, edits the
/// same file externally and compares every file after the cold restart.
@MainActor
final class StartupDraftTests: XCTestCase {
    let app = XCUIApplication()
    private var retry: XCUIElement { app.buttons["vault-recovery-retry"].firstMatch }
    private var keep: XCUIElement { app.buttons["vault-recovery-keep-both"].firstMatch }
    private var original: XCUIElement { app.buttons["note.Work/Brief.md"].firstMatch }
    private var copies: XCUIElementQuery {
        app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'note.recovered-'"))
    }

    private func launch(_ fixture: String) throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_DRAFT_FIXTURE"] == fixture)
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(retry.waitForExistence(timeout: 20))
        capture("Interrupted save")
    }

    func testResolveOneInterruptedSaveAndRestart() throws {
        try launch("published")
        XCTAssertTrue(keep.waitForExistence(timeout: 5))
        XCTAssertEqual(keep.label, "Keep both")
        XCTAssertTrue(app.staticTexts["Work/Brief.md"].firstMatch.exists)
        XCTAssertTrue(app.buttons["Manage vaults"].firstMatch.exists)
        retry.tap()
        XCTAssertTrue(keep.wait(for: \.isHittable, toEqual: true, timeout: 10))
        capture("Still requires a choice")
        keep.tap()
        assertNotes()
        capture("Both notes in Inbox")
        app.terminate()
        app.launch()
        assertNotes()
        capture("After relaunch")
        copies.firstMatch.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        XCTAssertTrue((editor.value as? String)?.contains("Draft from this device") == true)
        capture("Recovered draft")
    }

    func testDistinctDraftsSurviveRestart() throws {
        try launch("later")
        XCTAssertTrue(keep.waitForExistence(timeout: 5))
        keep.tap()
        assertNotes(copies: 2)
        capture("Both local drafts")
        app.terminate()
        app.launch()
        assertNotes(copies: 2)
        capture("Two drafts after restart")
    }

    func testUnrelatedJournalOffersNoDraftAction() throws {
        try launch("unrelated")
        XCTAssertFalse(keep.exists)
        XCTAssertTrue(app.buttons["Manage vaults"].firstMatch.exists)
        XCTAssertFalse(app.buttons["library.compose"].firstMatch.exists)
        capture("Unrelated save stays blocked")
    }

    private func assertNotes(copies count: Int = 1) {
        XCTAssertTrue(original.waitForExistence(timeout: 15))
        XCTAssertTrue(copies.firstMatch.waitForExistence(timeout: 8))
        XCTAssertEqual(copies.count, count)
        XCTAssertFalse(retry.exists)
        XCTAssertFalse(keep.exists)
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
