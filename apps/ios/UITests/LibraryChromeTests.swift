import XCTest

@MainActor
final class LibraryChromeTests: XCTestCase {
    let app = XCUIApplication()

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 20))
    }

    func testSidebarControlsAndSettings() {
        let gear = app.buttons["sidebar.settings"].firstMatch
        if UIDevice.current.userInterfaceIdiom == .phone {
            app.navigationBars.buttons.firstMatch.tap()
        } else if !gear.isHittable {
            app.buttons["tablet.toggleSidebar"].firstMatch.tap()
        }
        XCTAssertTrue(gear.wait(for: \.isHittable, toEqual: true, timeout: 8))
        capture("Sidebar")
        let folder = app.navigationBars.descendants(matching: .any)["vault.switcher"].firstMatch
        XCTAssertTrue(folder.isHittable)
        let sync = app.navigationBars.buttons.matching(identifier: "sidebar.sync")
        let controls = sync.allElementsBoundByIndex.filter { $0.isHittable && $0.frame.midX < folder.frame.midX }
        XCTAssertTrue(controls.contains { abs($0.frame.midY - folder.frame.midY) < 2 })
        XCTAssertFalse(app.buttons["Command Palette"].firstMatch.isHittable)
        gear.tap()
        XCTAssertTrue(app.buttons["Done"].firstMatch.waitForExistence(timeout: 6))
        capture("Settings")
    }

    func testCollectionTitleAppearsWhenScrolled() throws {
        let more = app.buttons["library.more"].firstMatch
        let header = app.navigationBars.containing(.button, identifier: "library.more").firstMatch
        capture("List at top")
        let inbox = header.staticTexts["Inbox"].firstMatch
        XCTAssertFalse(inbox.isHittable)
        let row = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'note.'")).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 8))
        let list = app.collectionViews.containing(.button, identifier: row.identifier).firstMatch
        let origin = app.coordinate(withNormalizedOffset: .zero)
        let center = row.frame.midX
        origin.withOffset(CGVector(dx: center, dy: app.frame.height * 0.72))
            .press(forDuration: 0.05, thenDragTo: origin.withOffset(CGVector(dx: center, dy: 175)))
        capture("List scrolled")
        XCTAssertTrue(inbox.waitForExistence(timeout: 4))
        let day = list.staticTexts["Today"].firstMatch
        if day.exists { XCTAssertLessThanOrEqual(day.frame.maxY, header.frame.maxY + 1) }
        more.tap()
        XCTAssertTrue(app.buttons["library.filter"].firstMatch.waitForExistence(timeout: 4))
        capture("List menu")
        XCTAssertFalse(app.buttons["Command Palette"].firstMatch.isHittable)
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
