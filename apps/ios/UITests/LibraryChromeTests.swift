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
        XCTAssertFalse(app.navigationBars.buttons["sidebar.sync"].exists)
        XCTAssertFalse(app.buttons["Command Palette"].firstMatch.isHittable)
        gear.tap()
        XCTAssertTrue(app.buttons["Done"].firstMatch.waitForExistence(timeout: 6))
        capture("Settings")
    }

    func testOnlyTheIconTrayRemains() {
        let row = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'note.'")).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 8))
        row.swipeRight()
        capture("Leading edge")
        XCTAssertFalse(app.buttons["editor-filename-title"].exists)
        let origin = row.coordinate(withNormalizedOffset: CGVector(dx: 0.88, dy: 0.5))
        origin.press(forDuration: 0.06, thenDragTo: origin.withOffset(CGVector(dx: -154, dy: 0)))
        let star = app.buttons["Add to Favorites"].firstMatch
        capture("Swipe actions")
        XCTAssertTrue(star.waitForExistence(timeout: 5))
        XCTAssertFalse(app.staticTexts["Favorite"].exists)
        star.tap()
        XCTAssertTrue(star.waitForNonExistence(timeout: 5))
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
