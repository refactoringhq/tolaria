import XCTest

@MainActor
final class SidebarCountTests: XCTestCase {
    let app = XCUIApplication()

    // The disposable vault contains one unarchived, unorganized Note named Current.md.
    func testTypeCountFollowsAnArchiveAndItsRollback() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_SIDEBAR_COUNTS"] == "1")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_DELAYED_FLAG_FAILURE_PATH"] = "Current.md"
        app.launch()
        let row = app.buttons["note.Current.md"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 20))
        app.showVaultSidebar()
        checkCounts(open: "1", archived: "0", screenshot: "Before archive")
        app.buttons["sidebar.All Notes"].firstMatch.tap()
        XCTAssertTrue(row.wait(for: \.isHittable, toEqual: true, timeout: 5))
        row.swipeLeft(velocity: .fast)
        let archive = app.buttons["Archive Note"].firstMatch
        if archive.exists && archive.isHittable { archive.tap() }
        XCTAssertTrue(row.waitForNonExistence(timeout: 3))
        app.showVaultSidebar()
        checkCounts(open: "0", archived: "1", screenshot: "Archive pending")
        let done = app.alerts.buttons["Done"].firstMatch
        XCTAssertTrue(done.waitForExistence(timeout: 12))
        done.tap()
        checkCounts(open: "1", archived: "0", screenshot: "Failed archive restored")
    }

    private func checkCounts(open: String, archived: String, screenshot: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = screenshot
        shot.lifetime = .keepAlways
        add(shot)
        for (identifier, count) in [("Inbox", open), ("All Notes", open), ("Archive", archived), ("Note", open)] {
            let item = app.buttons["sidebar." + identifier].firstMatch
            XCTAssertTrue(item.label.hasSuffix(count), "\(identifier) should show \(count), got \(item.label)")
        }
    }
}
