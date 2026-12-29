import XCTest

@MainActor
final class SidebarLegibilityTests: XCTestCase {
    let app = XCUIApplication()
    private var phone: Bool { UIDevice.current.userInterfaceIdiom == .phone }

    override func setUpWithError() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_SIDEBAR_LAYOUT"] == "1",
                          "Requires a disposable vault with the nested Research folder")
        if app.state != .notRunning { app.terminate() }
        XCUIDevice.shared.orientation = phone ? .portrait : .landscapeLeft
    }

    override func tearDown() {
        XCUIDevice.shared.orientation = .portrait
    }

    private func openSidebar(large: Bool) {
        let category = large ? "UICTContentSizeCategoryAccessibilityXXXL" : "UICTContentSizeCategoryL"
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US",
                               "-UIPreferredContentSizeCategoryName", category]
        app.launch()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 15))
        app.showVaultSidebar()
    }

    func testLargestTextKeepsSingleWordDestinationsTogether() {
        openSidebar(large: true)
        verifyDestinations("Large destinations")
    }

    func testStandardTextKeepsInlineCounts() {
        openSidebar(large: false)
        verifyDestinations("Standard destinations")
    }

    private func verifyDestinations(_ name: String) {
        let inbox = app.buttons["sidebar.Inbox"].firstMatch
        let archive = app.buttons["sidebar.Archive"].firstMatch
        XCTAssertTrue(inbox.waitForExistence(timeout: 5))
        capture(name)
        let height = inbox.frame.height
        reveal(archive)
        XCTAssertTrue(archive.label.contains("0"))
        XCTAssertEqual(archive.frame.height, height, accuracy: 2, "Archive should fit without hyphenation")
        archive.tap()
        if phone { app.showVaultSidebar() }
        XCTAssertTrue(archive.wait(for: \.isSelected, toEqual: true, timeout: 5))
        XCTAssertEqual(archive.frame.height, height, accuracy: 2)
        capture(name + " selected")
    }

    func testDeepFolderRetainsSpaceForNameAndCount() {
        openSidebar(large: true)
        let height = app.buttons["sidebar.Inbox"].firstMatch.frame.height
        let folder = app.buttons["sidebar.Research"].firstMatch
        reveal(folder)
        capture("Deep folder")
        XCTAssertTrue(folder.label.contains("1"))
        XCTAssertLessThan(folder.frame.height, height * 1.5, "Leave room for Research in at most two lines")
        folder.tap()
        let path = "One/Two/Three/Four/Five/Six/Seven/Eight/Nine/Ten/Research/Reference.md"
        XCTAssertTrue(app.buttons["note." + path].firstMatch.waitForExistence(timeout: 7))
        capture("Research open")
    }

    private func reveal(_ item: XCUIElement) {
        let predicate = NSPredicate(format: "identifier BEGINSWITH 'sidebar.'")
        let list = app.collectionViews.containing(predicate).firstMatch
        for _ in 0..<10 {
            if item.exists && list.frame.contains(item.frame) { break }
            list.swipeUp(velocity: 930)
        }
        XCTAssertTrue(item.isHittable)
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
