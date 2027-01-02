import XCTest

@MainActor
final class TrashSelectionFlowTests: XCTestCase {
    let app = XCUIApplication()

    // Disposable Inbox fixture. Spare.md has a body excerpt "Pay attention today".
    // Other.md has distinct text. Both are unorganized root-level notes.
    func testSearchDeletedExcerptAndRestoreBoth() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_TRASH_SELECTION_FIXTURE"] == "1")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        remove("Spare.md")
        remove("Other.md")
        if !app.buttons["sidebar.Trash"].firstMatch.isHittable {
            if app.buttons["tablet.toggleSidebar"].firstMatch.exists {
                tap("tablet.toggleSidebar")
            } else {
                app.navigationBars.buttons.firstMatch.tap()
            }
        }
        tap("sidebar.Trash")
        let first = app.buttons["trash.note.Spare.md"].firstMatch
        let second = app.buttons["trash.note.Other.md"].firstMatch
        XCTAssertTrue(second.waitForExistence(timeout: 8))
        tap("library.search")
        let field = app.textFields["library.filterField"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 4))
        field.typeText("attention")
        XCTAssertTrue(second.waitForNonExistence(timeout: 8))
        XCTAssertTrue(first.waitForExistence(timeout: 8))
        capture("Trash search matches the excerpt")
        tap("library.clearFilter")
        XCTAssertTrue(second.waitForExistence(timeout: 4))
        tap("trash.more")
        tap("Select notes")
        tap("trash.selectAll")
        capture("Restore both deleted notes")
        tap("trash.restoreSelection")
        tap("trash.all")
        XCTAssertTrue(app.buttons["note.Spare.md"].firstMatch.waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["note.Other.md"].firstMatch.waitForExistence(timeout: 10))
    }

    private func remove(_ path: String) {
        let row = app.buttons["note." + path].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 20))
        let start = row.coordinate(withNormalizedOffset: CGVector(dx: 0.88, dy: 0.5))
        let end = row.coordinate(withNormalizedOffset: CGVector(dx: 0.46, dy: 0.5))
        start.press(forDuration: 0.06, thenDragTo: end, withVelocity: 310, thenHoldForDuration: 0.1)
        tap("Move to Trash")
        tap("Move to Trash")
        XCTAssertTrue(row.waitForNonExistence(timeout: 8))
    }

    private func tap(_ id: String) {
        let button = app.buttons[id].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 8), id)
        button.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
