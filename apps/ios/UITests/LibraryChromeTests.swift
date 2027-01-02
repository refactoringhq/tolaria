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
        let vault = app.buttons["settings.vaults"].firstMatch
        let sync = app.buttons["settings.sync"].firstMatch
        let theme = app.segmentedControls["settings.theme"].firstMatch
        XCTAssertTrue(vault.wait(for: \.isHittable, toEqual: true, timeout: 4))
        XCTAssertTrue(sync.isHittable)
        XCTAssertTrue(theme.exists)
        XCTAssertLessThan(vault.frame.midY, sync.frame.midY)
        XCTAssertLessThan(sync.frame.midY, theme.frame.midY)
        capture("Settings")
    }

    func testFavoriteTrayMatchesTheDevice() {
        let row = app.markdownRows.firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 8))
        let tablet = UIDevice.current.userInterfaceIdiom == .pad
        let original = app.initialDocument()
        if !tablet {
            row.swipeRight()
            capture("Leading edge")
            XCTAssertFalse(app.buttons["editor-filename-title"].exists)
        }
        row.revealFavoriteTray()
        let star = app.buttons[tablet ? "swipe.favorite" : "Add to Favorites"].firstMatch
        capture("Swipe actions")
        XCTAssertTrue(star.waitForExistence(timeout: 5))
        if tablet {
            XCTAssertTrue(app.buttons["swipe.file"].firstMatch.isHittable)
        } else {
            XCTAssertFalse(app.staticTexts["Favorite"].exists)
        }
        star.tap()
        XCTAssertTrue(star.waitForNonExistence(timeout: 5))
        app.verifyDocument(original)
    }

    func testCollectionTitleAppearsWhenScrolled() throws {
        let more = app.buttons["library.more"].firstMatch
        let header = app.navigationBars.containing(.button, identifier: "library.more").firstMatch
        capture("List at top")
        let inbox = header.descendants(matching: .any).matching(NSPredicate(
            format: "label BEGINSWITH 'Inbox' AND elementType != %d", XCUIElement.ElementType.button.rawValue
        )).firstMatch
        if UIDevice.current.userInterfaceIdiom == .pad {
            XCTAssertTrue(inbox.waitForExistence(timeout: 4))
        } else {
            XCTAssertFalse(inbox.isHittable)
        }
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
