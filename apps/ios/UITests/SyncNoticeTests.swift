import XCTest

/// Opt in with an isolated, linked Files folder and two different additions
/// at the same path. Neither side should have a sync error before launch.
@MainActor
final class SyncNoticeTests: XCTestCase {
    let app = XCUIApplication()
    private var review: XCUIElement { app.buttons["vault-notice-manage"].firstMatch }
    private var dismiss: XCUIElement { app.buttons["vault-notice-dismiss"].firstMatch }
    private var compose: XCUIElement { app.buttons["library.compose"].firstMatch }
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var conflict: String { "Review the conflicting versions before continuing sync." }

    override func setUpWithError() throws {
        continueAfterFailure = false
        let environment = ProcessInfo.processInfo.environment
        try XCTSkipUnless(environment["TOLARIA_CONFLICT_FIXTURE"] == "linked-additions",
                          "Requires two different synthetic additions to a linked workspace")
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
    }

    func testReviewKeepsEditingAvailableAndPreservesBothVersions() throws {
        try expectNotice()
        review.tap()
        try expectConflict()
        tap("Done")
        XCTAssertTrue(compose.waitForExistence(timeout: 8))
        XCTAssertFalse(review.exists)
        try editWhilePaused()
        app.terminate()
        app.launch()
        try resumeAndResolve()
    }

    func testInterruptedReviewResumesFromSync() throws {
        try resumeAndResolve()
    }

    private func resumeAndResolve() throws {
        let status = app.showSidebarSync()
        XCTAssertEqual(status.value as? String, conflict)
        XCTAssertFalse(review.exists)
        status.tap()
        tap("Sync now")
        try expectConflict()
        try keepBoth()
    }

    func testDismissLeavesTheConflictAccessibleThroughSync() throws {
        try expectNotice()
        dismiss.tap()
        XCTAssertTrue(review.waitForNonExistence(timeout: 5))
        XCTAssertTrue(compose.isHittable)
        let status = app.showSidebarSync()
        XCTAssertEqual(status.value as? String, conflict)
        capture("Dismissed with sync still paused")
        status.tap()
        try expectConflict()
        try keepBoth()
    }

    func testNoticeExpiresWithoutOpeningAWindow() throws {
        try expectNotice()
        XCTAssertTrue(review.waitForNonExistence(timeout: 15))
        XCTAssertFalse(app.sheets.firstMatch.exists)
        XCTAssertTrue(compose.isHittable)
        let status = app.showSidebarSync()
        XCTAssertEqual(status.value as? String, conflict)
        capture("Sync stays accessible after timeout")
        status.tap()
        try expectConflict()
        try keepBoth()
    }

    private func expectNotice() throws {
        let visible = review.waitForExistence(timeout: 18)
        capture("Automatic sync detected a conflict")
        XCTAssertTrue(visible)
        XCTAssertTrue(review.isHittable)
        XCTAssertTrue(dismiss.isHittable)
        XCTAssertFalse(app.alerts.firstMatch.exists)
        XCTAssertFalse(app.sheets.firstMatch.exists)
        XCTAssertTrue(compose.isHittable)
    }

    private func expectConflict() throws {
        XCTAssertTrue(app.staticTexts["This device"].firstMatch.waitForExistence(timeout: 12))
        let other = app.staticTexts["Other version"].firstMatch
        XCTAssertTrue(other.waitForExistence(timeout: 6))
        XCTAssertTrue(other.isHittable)
        XCTAssertFalse(review.exists)
        capture("Compare both versions")
    }

    private func editWhilePaused() throws {
        compose.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        editor.tap()
        let message = "Still editing while sync is paused"
        editor.typeText(message)
        let keyboard = app.keyboards.firstMatch
        XCTAssertTrue(keyboard.waitForExistence(timeout: 5))
        let lost = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: keyboard)
        lost.isInverted = true
        wait(for: [lost], timeout: 8)
        XCTAssertTrue((editor.value as? String)?.contains(message) == true)
        XCTAssertFalse(review.exists)
        capture("Editing while sync is paused")
        tap("note.done")
    }

    private func keepBoth() throws {
        let label = NSPredicate(format: "label CONTAINS 'Review conflicts'")
        let picker = app.buttons.matching(label).firstMatch
        XCTAssertTrue(picker.waitForExistence(timeout: 5))
        if !picker.isHittable { app.staticTexts["This device"].firstMatch.swipeUp() }
        picker.tap()
        tap("Keep both")
        let apply = app.buttons["Apply choices and continue"].firstMatch
        if !apply.wait(for: \.isHittable, toEqual: true, timeout: 3) {
            // The version text is selectable. Scroll from the picker instead.
            picker.swipeUp()
        }
        XCTAssertTrue(apply.waitForExistence(timeout: 5))
        XCTAssertTrue(apply.wait(for: \.isEnabled, toEqual: true, timeout: 6))
        apply.tap()
        XCTAssertTrue(app.staticTexts["Saved to folder"].firstMatch.waitForExistence(timeout: 45))
        capture("Both versions saved to Files")
        tap("Done")
        if UIDevice.current.userInterfaceIdiom == .phone { app.showInboxFromSidebar() }
        XCTAssertTrue(compose.waitForExistence(timeout: 8))
        XCTAssertFalse(review.exists)
    }

    private func tap(_ id: String) {
        let button = app.buttons[id].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 10), id)
        button.tap()
    }

    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
