import XCTest

@MainActor
final class PaletteColumnTests: XCTestCase {
    let app = XCUIApplication()
    private var paletteSearch: XCUIElement { app.searchFields["Search"].firstMatch }

    func testReturnOpensTheCurrentSavedViewInsteadOfTheInbox() {
        searchColumns(in: "view.views/active-projects.yml")
        verifyCommand("Customize Start here! columns")
        let name = app.textFields["view.name"].firstMatch
        XCTAssertTrue(name.waitForExistence(timeout: 7))
        XCTAssertEqual(name.value as? String, "Start here!")
        XCTAssertTrue(app.buttons["view.display"].firstMatch.waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["primaryList.fields"].firstMatch.exists)
        capture("Columns for the selected saved view")
    }

    func testReturnOpensTheCurrentType() {
        searchColumns(in: "sidebar.Project")
        verifyCommand("Customize columns")
        let type = app.textFields["type.canonical"].firstMatch
        XCTAssertTrue(type.waitForExistence(timeout: 7))
        XCTAssertEqual(type.value as? String, "Project")
        XCTAssertFalse(app.buttons["primaryList.fields"].firstMatch.exists)
        capture("Columns for the selected Type")
    }

    func testInboxHasOnlyItsOwnColumnsCommand() {
        searchColumns(in: nil)
        verifyCommand("Customize Inbox columns")
        XCTAssertTrue(app.buttons["primaryList.fields"].firstMatch.waitForExistence(timeout: 7))
        capture("Inbox column settings")
    }

    private func searchColumns(in item: String?) {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 20))
        if let item { select(item) }
        tap("library.more")
        tap("Command Palette")
        let search = paletteSearch
        XCTAssertTrue(search.waitForExistence(timeout: 6))
        search.tap()
        search.typeText("Customize columns")
    }

    private func select(_ item: String) {
        if UIDevice.current.userInterfaceIdiom == .phone {
            app.navigationBars.buttons.firstMatch.tap()
        } else if !app.buttons["sidebar.Inbox"].firstMatch.isHittable {
            tap("tablet.toggleSidebar")
        }
        XCTAssertTrue(app.buttons["sidebar.Inbox"].firstMatch.waitForExistence(timeout: 7))
        let list = app.collectionViews.containing(NSPredicate(format: "identifier == 'sidebar.Inbox'")).firstMatch
        for _ in 0..<3 {
            let itemButton = app.buttons[item].firstMatch
            if itemButton.exists && itemButton.isHittable { break }
            list.swipeUp(velocity: 600)
        }
        tap(item)
    }

    private func verifyCommand(_ title: String) {
        let options = app.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'columns'"))
        let appeared = options.firstMatch.waitForExistence(timeout: 6)
        capture("Search for " + title)
        XCTAssertTrue(appeared)
        XCTAssertEqual(options.count, 1)
        XCTAssertTrue(options.firstMatch.label.contains(title), options.firstMatch.label)
        paletteSearch.typeText("\n")
    }

    private func tap(_ id: String) {
        let buttons = app.buttons.matching(NSPredicate(format: "identifier == %@ OR label == %@", id, id))
        XCTAssertTrue(buttons.firstMatch.waitForExistence(timeout: 8), id)
        guard let button = buttons.allElementsBoundByIndex.first(where: { $0.isHittable }) else {
            return XCTFail("No visible command for \(id)")
        }
        button.tap()
    }

    private func capture(_ name: String) {
        let screenshot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        screenshot.name = name
        screenshot.lifetime = .keepAlways
        add(screenshot)
    }
}
