import XCTest

@MainActor
final class NoteSwipeFlowTests: XCTestCase {
    let app = XCUIApplication()
    private var tablet: Bool { UIDevice.current.userInterfaceIdiom == .pad }
    private var inboxAction: XCUIElement { app.buttons[tablet ? "Archive Note" : "Mark as Organized"].firstMatch }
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
        drag(row, fraction: tablet ? 0.58 : 0.66, speed: 1_300)
        capture("Actions after partial swipe")
        checkTray()
        XCTAssertTrue(row.exists)
        XCTAssertFalse(undo.exists)
        row.coordinate(withNormalizedOffset: CGVector(dx: 0.15, dy: 0.5)).tap()
        XCTAssertTrue(inboxAction.waitForNonExistence(timeout: 4))
        XCTAssertTrue(row.isHittable)
        app.verifyDocument(original)
        XCTAssertFalse(undo.exists)
        capture("Closed without choosing an action")
    }

    func testTabletLeadingSwipeOffersFilingAndFullSwipeOnlyTogglesFavorite() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad)
        let original = app.initialDocument()
        let target = app.markdownRows.matching(NSPredicate(format: "selected == NO")).firstMatch
        XCTAssertTrue(target.waitForExistence(timeout: 5))
        let row = app.buttons[target.identifier].firstMatch
        let star = app.buttons["swipe.favorite"].firstMatch
        let file = app.buttons["swipe.file"].firstMatch
        swipeLeading(row, fraction: 0.38)
        XCTAssertTrue(star.waitForExistence(timeout: 4))
        XCTAssertTrue(file.isHittable)
        XCTAssertEqual(file.label, "Mark as Organized")
        XCTAssertFalse(app.buttons["Move to Trash"].firstMatch.exists)
        XCTAssertFalse(app.buttons["Archive Note"].firstMatch.exists)
        XCTAssertGreaterThanOrEqual(star.frame.width, 44)
        XCTAssertGreaterThanOrEqual(file.frame.width, 44)
        XCTAssertLessThanOrEqual(star.frame.maxX, file.frame.minX + 1)
        let prior = star.label
        capture("Leading Favorite and File actions")
        row.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.5)).tap()
        XCTAssertTrue(star.waitForNonExistence(timeout: 4))
        XCTAssertFalse(undo.exists)
        swipeLeading(row, fraction: 0.76)
        XCTAssertTrue(row.isHittable)
        swipeLeading(row, fraction: 0.38)
        XCTAssertTrue(star.waitForExistence(timeout: 4))
        XCTAssertNotEqual(star.label, prior)
        star.tap()
        XCTAssertTrue(star.waitForNonExistence(timeout: 4))
        swipeLeading(row, fraction: 0.38)
        XCTAssertTrue(star.waitForExistence(timeout: 4))
        XCTAssertEqual(star.label, prior)
        file.tap()
        XCTAssertTrue(row.waitForNonExistence(timeout: 5))
        XCTAssertTrue(undo.waitForExistence(timeout: 5))
        undo.tap()
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        app.verifyDocument(original)
    }

    private func swipeLeading(_ row: XCUIElement, fraction: CGFloat) {
        let start = row.coordinate(withNormalizedOffset: CGVector(dx: 0.12, dy: 0.5))
        let end = row.coordinate(withNormalizedOffset: CGVector(dx: 0.12 + fraction, dy: 0.5))
        start.press(forDuration: 0.06, thenDragTo: end, withVelocity: 420, thenHoldForDuration: 0.1)
    }

    func testDeleteRequiresAnExplicitTapAndCancelKeepsTheRow() {
        let row = app.buttons[notes.firstMatch.identifier].firstMatch
        drag(row, fraction: 0.42, speed: 310)
        checkTray()
        let trash = app.buttons["Move to Trash"].firstMatch
        let origin = trash.frame
        trash.tap()
        let confirmation = app.buttons["Move to Trash"].firstMatch
        XCTAssertTrue(confirmation.waitForExistence(timeout: 5))
        capture("Delete still requires confirmation")
        checkDeleteAnchor(in: app, title: "Move to Trash", source: origin)
        if UIDevice.current.userInterfaceIdiom == .pad {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.2)).tap()
        } else {
            app.buttons["Cancel"].firstMatch.tap()
        }
        XCTAssertTrue(confirmation.waitForNonExistence(timeout: 4))
        XCTAssertTrue(row.isHittable)
        XCTAssertFalse(undo.exists)
    }

    func testSlowFullSwipeMovesExactlyOneNoteAndUndoSurvivesRelaunch() {
        let path = notes.firstMatch.identifier
        let row = app.buttons[path].firstMatch
        let next = app.buttons[notes.element(boundBy: 1).identifier].firstMatch
        capture("Before full swipe")
        drag(row, fraction: 0.70, speed: 255)
        XCTAssertTrue(undo.waitForExistence(timeout: 6))
        XCTAssertTrue(row.waitForNonExistence(timeout: 4))
        XCTAssertTrue(next.isHittable)
        capture(tablet ? "One archived note" : "One organized note")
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

    func testTabletFullSwipesArchiveAndRestoreTheSameInboxNote() throws {
        try XCTSkipUnless(tablet)
        let path = notes.firstMatch.identifier
        let row = app.buttons[path].firstMatch
        drag(row, fraction: 0.76, speed: 450)
        XCTAssertTrue(row.waitForNonExistence(timeout: 5))
        XCTAssertFalse(app.buttons["Move to Trash"].firstMatch.exists)
        show("Archive")
        XCTAssertTrue(row.waitForExistence(timeout: 6))
        capture("Inbox note archived by full swipe")
        drag(row, fraction: 0.76, speed: 450)
        XCTAssertTrue(row.waitForNonExistence(timeout: 5))
        XCTAssertFalse(app.buttons["Move to Trash"].firstMatch.exists)
        show("Inbox")
        XCTAssertTrue(row.waitForExistence(timeout: 6))
        XCTAssertEqual(app.buttons.matching(identifier: path).count, 1)
        capture("Full swipe restored the same Inbox note")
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
        let remove = app.buttons["Move to Trash"].firstMatch
        let primary = inboxAction
        XCTAssertTrue(primary.waitForExistence(timeout: 4))
        for button in tablet ? [remove, primary] : [favorite, remove, primary] {
            XCTAssertTrue(button.isHittable)
            XCTAssertGreaterThanOrEqual(button.frame.width, 44)
            XCTAssertGreaterThanOrEqual(button.frame.height, 44)
        }
        if tablet {
            XCTAssertFalse(favorite.exists)
            XCTAssertFalse(app.buttons["swipe.file"].firstMatch.exists)
            XCTAssertEqual(remove.frame.width, primary.frame.width, accuracy: 1)
        } else {
            XCTAssertLessThanOrEqual(favorite.frame.maxX, remove.frame.minX + 1)
        }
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
