import XCTest

@MainActor
final class LibraryAccessibilityTests: XCTestCase {
    // The audit covers the entire window. On iPad the adjacent editor needs a separate fixture.
    func testInboxWithPreviewsAndSearchPassesTheSystemAudit() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .phone)
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_LIBRARY_AUDIT"] == "1",
                          "Requires a populated Inbox with note previews and timestamps")
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let notes = NSPredicate(format: "identifier BEGINSWITH 'note.' AND identifier ENDSWITH '.md'")
        let rows = app.buttons.matching(notes)
        XCTAssertTrue(rows.firstMatch.wait(for: \.isHittable, toEqual: true, timeout: 20))
        XCTAssertTrue(app.buttons["library.search"].firstMatch.isHittable)
        XCTAssertTrue(app.buttons["library.compose"].firstMatch.isHittable)
        XCTAssertTrue(app.buttons["library.more"].firstMatch.isHittable)
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "Inbox audit"
        shot.lifetime = .keepAlways
        add(shot)
        try app.performAccessibilityAudit()
    }
}
