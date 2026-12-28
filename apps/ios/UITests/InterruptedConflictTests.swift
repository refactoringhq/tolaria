import XCTest

/// Manual Git fixture with a saved divergence and an interrupted fetch.
@MainActor
final class InterruptedConflictTests: XCTestCase {
    let app = XCUIApplication()
    let conflict = "Review the conflicting versions before continuing sync."

    func testInterruptedReviewRemainsInSidebarOnlyAfterRelaunch() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_CONFLICT_UPGRADE"] == "1")
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        for launch in 1...2 {
            app.launch()
            let list = app.navigationBars.containing(.button, identifier: "library.more").firstMatch
            XCTAssertTrue(list.buttons["library.more"].wait(for: \.isHittable, toEqual: true, timeout: 20))
            XCTAssertFalse(list.buttons["sync.status"].exists)
            XCTAssertFalse(list.buttons["sidebar.sync"].exists)
            capture("Note list \(launch)")
            let sync = app.showSidebarSync()
            capture("Sidebar \(launch)")
            let value = sync.value as? String
            sync.tap()
            XCTAssertTrue(app.buttons["Done"].firstMatch.waitForExistence(timeout: 7))
            capture("Sync details \(launch)")
            XCTAssertEqual(value, conflict)
            XCTAssertTrue(app.staticTexts[conflict].firstMatch.exists)
            app.terminate()
        }
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
