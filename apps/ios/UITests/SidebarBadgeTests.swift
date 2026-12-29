import XCTest

@MainActor
final class SidebarBadgeTests: XCTestCase {
    let app = XCUIApplication()

    func testOpenFolderInALargeVaultAndReturnToItsCounts() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_SHELF_FIXTURE"] == "1",
                          "Requires 120 shelves of 20 notes under Books and ten other notes")
        continueAfterFailure = false
        let phone = UIDevice.current.userInterfaceIdiom == .phone
        let original = XCUIDevice.shared.orientation
        defer { XCUIDevice.shared.orientation = original }
        XCUIDevice.shared.orientation = phone ? .portrait : .landscapeLeft
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 60))
        app.showVaultSidebar()
        check("All Notes", count: "2,410")
        capture("Library counts")
        let shelf = app.buttons["sidebar.Shelf 000"].firstMatch
        reveal(shelf)
        check("Books", count: "2,400")
        check("Shelf 000", count: "20")
        capture("Shelf counts")
        shelf.tap()
        let row = app.buttons["note.Books/Shelf 000/Volume 2280.md"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 8))
        XCTAssertFalse(app.buttons["note.Books/Shelf 001/Volume 2281.md"].firstMatch.exists)
        capture("Open shelf")
        if phone { app.showVaultSidebar() }
        reveal(shelf)
        XCTAssertTrue(shelf.isSelected)
        check("Shelf 000", count: "20")
        capture("Selected shelf")
    }

    private func check(_ name: String, count: String) {
        let row = app.buttons["sidebar." + name].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        XCTAssertTrue(row.label.contains(count), row.label)
    }

    private func reveal(_ row: XCUIElement) {
        let predicate = NSPredicate(format: "identifier BEGINSWITH 'sidebar.'")
        let list = app.collectionViews.containing(predicate).firstMatch
        for _ in 0..<4 {
            if row.exists && list.frame.contains(row.frame) { break }
            list.swipeUp(velocity: 500)
        }
        XCTAssertTrue(row.isHittable)
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
