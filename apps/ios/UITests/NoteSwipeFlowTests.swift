import XCTest

@MainActor
final class NoteSwipeFlowTests: XCTestCase {
    let app = XCUIApplication()
    private var undo: XCUIElement { app.buttons["workspace.undo"].firstMatch }
    private var notes: XCUIElementQuery {
        app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'note.' AND identifier ENDSWITH '.md'"))
    }

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(notes.firstMatch.waitForExistence(timeout: 20))
    }

    func testFastPartialSwipeOnlyRevealsAndClosingLeavesTheNoteInPlace() {
        let original = app.initialDocument()
        let target = app.markdownRows.matching(NSPredicate(format: "selected == NO")).firstMatch
        XCTAssertTrue(target.waitForExistence(timeout: 5))
        let row = app.buttons[target.identifier].firstMatch
        capture("Inbox before trailing swipe")
        drag(row, fraction: 0.66, speed: 1_300)
        capture("Actions after partial swipe")
        checkTray()
        XCTAssertTrue(row.exists)
        XCTAssertFalse(undo.exists)
        row.coordinate(withNormalizedOffset: CGVector(dx: 0.15, dy: 0.5)).tap()
        XCTAssertTrue(app.buttons["Mark as Organized"].firstMatch.waitForNonExistence(timeout: 4))
        XCTAssertTrue(row.isHittable)
        app.verifyDocument(original)
        XCTAssertFalse(undo.exists)
        capture("Closed without choosing an action")
    }

    func testDeleteRequiresAnExplicitTapAndCancelKeepsTheRow() {
        let row = app.buttons[notes.firstMatch.identifier].firstMatch
        drag(row, fraction: 0.42, speed: 310)
        checkTray()
        let trash = app.buttons["Delete Note"].firstMatch
        let origin = trash.frame
        trash.tap()
        let confirmation = app.buttons["Delete Note"].firstMatch
        XCTAssertTrue(confirmation.waitForExistence(timeout: 5))
        capture("Delete still requires confirmation")
        checkDeleteAnchor(in: app, title: "Delete Note", source: origin)
        if UIDevice.current.userInterfaceIdiom == .pad {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.2)).tap()
        } else {
            app.buttons["Cancel"].firstMatch.tap()
        }
        XCTAssertTrue(confirmation.waitForNonExistence(timeout: 4))
        XCTAssertTrue(row.isHittable)
        XCTAssertFalse(undo.exists)
    }

    func testSlowFullSwipeOrganizesExactlyOneNoteAndUndoSurvivesRelaunch() {
        let path = notes.firstMatch.identifier
        let row = app.buttons[path].firstMatch
        let next = app.buttons[notes.element(boundBy: 1).identifier].firstMatch
        capture("Before full swipe")
        drag(row, fraction: 0.70, speed: 255)
        XCTAssertTrue(undo.waitForExistence(timeout: 6))
        XCTAssertTrue(row.waitForNonExistence(timeout: 4))
        XCTAssertTrue(next.isHittable)
        capture("One organized note")
        undo.tap()
        XCTAssertTrue(row.waitForExistence(timeout: 6))
        XCTAssertTrue(undo.waitForNonExistence(timeout: 4))
        app.terminate()
        app.launch()
        XCTAssertTrue(row.waitForExistence(timeout: 18))
        XCTAssertEqual(app.buttons.matching(identifier: path).count, 1)
        XCTAssertTrue(next.exists)
        capture("Restored once after restart")
    }

    func testFastFullSwipeArchivesAndExplicitRestoreSurvivesRelaunch() {
        show("All Notes")
        let path = notes.firstMatch.identifier
        let row = app.buttons[path].firstMatch
        capture("Original note in All Notes")
        drag(row, fraction: 0.70, speed: 1_300)
        XCTAssertTrue(undo.waitForExistence(timeout: 7))
        XCTAssertTrue(row.waitForNonExistence(timeout: 5))
        show("Archive")
        XCTAssertTrue(row.waitForExistence(timeout: 6))
        drag(row, fraction: 0.42, speed: 450)
        let restore = app.buttons["Unarchive Note"].firstMatch
        XCTAssertTrue(restore.waitForExistence(timeout: 4))
        capture("Restore in Archive")
        restore.tap()
        XCTAssertTrue(row.waitForNonExistence(timeout: 5))
        XCTAssertTrue(undo.waitForExistence(timeout: 7))
        app.terminate()
        app.launch()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 20))
        show("All Notes")
        XCTAssertTrue(row.waitForExistence(timeout: 6))
        XCTAssertEqual(app.buttons.matching(identifier: path).count, 1)
        capture("Restored note in All Notes")
    }

    private func show(_ title: String) {
        let item = app.buttons["sidebar." + title].firstMatch
        if UIDevice.current.userInterfaceIdiom == .phone {
            app.navigationBars.buttons.firstMatch.tap()
        } else if !item.isHittable {
            app.buttons["tablet.toggleSidebar"].firstMatch.tap()
        }
        XCTAssertTrue(item.waitForExistence(timeout: 6))
        item.tap()
        XCTAssertTrue(app.navigationBars[title].firstMatch.waitForExistence(timeout: 6))
        XCTAssertTrue(notes.firstMatch.waitForExistence(timeout: 6))
    }

    private func checkTray() {
        let favorite = app.buttons.matching(NSPredicate(
            format: "label IN %@", ["Remove from Favorites", "Add to Favorites"]
        )).firstMatch
        let remove = app.buttons["Delete Note"].firstMatch
        let primary = app.buttons["Mark as Organized"].firstMatch
        XCTAssertTrue(primary.waitForExistence(timeout: 4))
        for button in [favorite, remove, primary] {
            XCTAssertTrue(button.isHittable)
            XCTAssertGreaterThanOrEqual(button.frame.width, 44)
            XCTAssertGreaterThanOrEqual(button.frame.height, 44)
        }
        XCTAssertLessThanOrEqual(favorite.frame.maxX, remove.frame.minX + 1)
        XCTAssertLessThanOrEqual(remove.frame.maxX, primary.frame.minX + 1)
    }

    private func drag(_ row: XCUIElement, fraction: CGFloat, speed: XCUIGestureVelocity) {
        let start = row.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5))
        let end = row.coordinate(withNormalizedOffset: CGVector(dx: 0.9 - fraction, dy: 0.5))
        start.press(forDuration: 0.06, thenDragTo: end, withVelocity: speed, thenHoldForDuration: 0.1)
    }

    private func capture(_ name: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }
}
