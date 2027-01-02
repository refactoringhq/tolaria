import XCTest

@MainActor
final class FavoritesCollectionFlowTests: XCTestCase {
    private let app = XCUIApplication()
    private var shortcuts: XCUIElementQuery {
        app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'sidebar.favorite.'"))
    }

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_WELCOME_TOUR"] = "0"
        app.launch()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 20))
        app.showVaultSidebar()
    }

    func testFavoritesOpensFromBrowseEvenWithoutShortcuts() {
        if app.buttons["favorites.collapse"].firstMatch.exists { app.showFavoriteShortcuts() }
        let canMoveDown = shortcuts.count > 1
        let first = shortcuts.firstMatch
        let path = first.exists ? String(first.identifier.dropFirst("sidebar.favorite.".count)) : nil
        tap("sidebar.Favorites")
        let destination = path.map { "note." + $0 } ?? "favorites.seeAll"
        let item = app.buttons[destination].firstMatch
        XCTAssertTrue(item.wait(for: \.isHittable, toEqual: true, timeout: 8))
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = "Favorites"
        shot.lifetime = .keepAlways
        add(shot)
        if path == nil {
            item.tap()
            XCTAssertTrue(item.waitForNonExistence(timeout: 5))
        } else if canMoveDown {
            item.press(forDuration: 0.85)
            let down = app.buttons["preview.moveFavoriteDown"].firstMatch
            XCTAssertTrue(down.waitForExistence(timeout: 5))
            XCTAssertTrue(down.isEnabled)
            XCTAssertFalse(app.buttons["preview.moveFavoriteUp"].firstMatch.isEnabled)
            app.buttons["preview.close"].firstMatch.tap()
        }
    }

    func testFavoriteReorderingIsHiddenWhenSortedOrFiltered() throws {
        if app.buttons["favorites.collapse"].firstMatch.exists { app.showFavoriteShortcuts() }
        try XCTSkipUnless(shortcuts.count > 1, "Needs a disposable vault with two starred notes")
        tap("sidebar.Favorites")
        sort("Title")
        checkHiddenReorder()
        sort("Favorite order")
        tap("library.more")
        tap("library.filter")
        let field = app.textFields["library.filterField"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        checkHiddenReorder()
    }

    func testFavoriteShortcutsStartCollapsedAndCanBeToggledIndependently() throws {
        let disclosure = app.buttons["favorites.collapse"].firstMatch
        try XCTSkipUnless(disclosure.exists, "Needs a disposable vault with a starred note")
        XCTAssertFalse(shortcuts.firstMatch.exists)
        XCTAssertEqual(disclosure.label, "Expand Favorites")
        app.showFavoriteShortcuts()
        XCTAssertEqual(disclosure.label, "Collapse Favorites")
        disclosure.tap()
        XCTAssertTrue(shortcuts.firstMatch.waitForNonExistence(timeout: 5))
        XCTAssertEqual(disclosure.label, "Expand Favorites")
        XCTAssertTrue(app.buttons["sidebar.Favorites"].firstMatch.isHittable)
    }

    func testSelectedFavoritesKeepsItsOwnDisclosureOnPhone() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .phone)
        let disclosure = app.buttons["favorites.collapse"].firstMatch
        try XCTSkipUnless(disclosure.exists, "Needs a disposable vault with a starred note")
        tap("sidebar.Favorites")
        XCTAssertTrue(app.buttons["library.more"].firstMatch.wait(for: \.isHittable, toEqual: true, timeout: 5))
        app.showVaultSidebar()
        let row = app.buttons["sidebar.Favorites"].firstMatch
        XCTAssertTrue(row.wait(for: \.isSelected, toEqual: true, timeout: 5))
        XCTAssertTrue(disclosure.isHittable)
        XCTAssertLessThanOrEqual(row.frame.maxX, disclosure.frame.minX + 1)
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = "Selected Favorites with independent disclosure"
        shot.lifetime = .keepAlways
        add(shot)
        app.showFavoriteShortcuts()
        XCTAssertTrue(row.isSelected)
    }

    private func checkHiddenReorder() {
        let note = NSPredicate(format: "identifier BEGINSWITH 'note.' AND identifier ENDSWITH[c] '.md'")
        let first = app.buttons.matching(note).firstMatch
        XCTAssertTrue(first.wait(for: \.isHittable, toEqual: true, timeout: 5))
        first.press(forDuration: 0.85)
        let close = app.buttons["preview.close"].firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["preview.moveFavoriteDown"].firstMatch.exists)
        XCTAssertFalse(app.buttons["preview.moveFavoriteUp"].firstMatch.exists)
        close.tap()
        XCTAssertTrue(close.waitForNonExistence(timeout: 5))
    }

    private func sort(_ name: String) {
        tap("library.more")
        let action = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", name)).firstMatch
        XCTAssertTrue(action.waitForExistence(timeout: 5))
        action.tap()
    }

    private func tap(_ id: String) {
        let button = app.buttons[id].firstMatch
        XCTAssertTrue(button.wait(for: \.isHittable, toEqual: true, timeout: 5), id)
        button.tap()
    }
}
