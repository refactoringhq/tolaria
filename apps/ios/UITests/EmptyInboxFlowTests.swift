import XCTest

@MainActor
final class EmptyInboxFlowTests: XCTestCase {
    private let app = XCUIApplication()

    override func setUpWithError() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_EMPTY_INBOX"] == "1")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_WELCOME_TOUR"] = "0"
    }

    func testNewNoteFromEmptyInboxOpensTheEditor() {
        app.launch()
        let title = UIDevice.current.userInterfaceIdiom == .pad ? "New vault is ready" : "Your inbox is clear"
        XCTAssertTrue(app.staticTexts[title].firstMatch.waitForExistence(timeout: 12))
        let create = app.buttons["inbox.newNote"].firstMatch
        XCTAssertTrue(create.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCTAssertGreaterThanOrEqual(create.frame.height, 44)
        capture("Inbox before first capture")
        create.tap()
        XCTAssertTrue(app.textViews["note-text"].firstMatch.waitForExistence(timeout: 10))
        XCTAssertTrue(create.waitForNonExistence(timeout: 6))
    }

    func testFirstNoteCanOpenTheTypeEditorWithoutCreatingADraft() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad)
        app.launch()
        let browse = app.buttons["inbox.templates"].firstMatch
        XCTAssertTrue(browse.wait(for: \.isHittable, toEqual: true, timeout: 12))
        browse.tap()
        let addType = app.buttons["New type"].firstMatch
        XCTAssertTrue(addType.wait(for: \.isHittable, toEqual: true, timeout: 6))
        capture("First note templates menu")
        addType.tap()
        XCTAssertTrue(app.textFields["type.name"].firstMatch.waitForExistence(timeout: 6))
        XCTAssertFalse(app.textViews["note-text"].firstMatch.exists)
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
