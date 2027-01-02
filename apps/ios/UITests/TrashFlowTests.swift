import XCTest

@MainActor
final class TrashFlowTests: XCTestCase {
    let app = XCUIApplication()

    func testReadOnlyPreviewCancelPurgeAndRestore() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_TRASH_FIXTURE"] == "1")
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let row = app.buttons["note.Spare.md"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 20))
        let start = row.coordinate(withNormalizedOffset: CGVector(dx: 0.88, dy: 0.5))
        let end = row.coordinate(withNormalizedOffset: CGVector(dx: 0.46, dy: 0.5))
        start.press(forDuration: 0.06, thenDragTo: end, withVelocity: 310, thenHoldForDuration: 0.1)
        tap("Move to Trash")
        tap("Move to Trash")
        XCTAssertTrue(row.waitForNonExistence(timeout: 6))
        if !app.buttons["sidebar.Trash"].firstMatch.isHittable {
            if app.buttons["tablet.toggleSidebar"].firstMatch.exists {
                tap("tablet.toggleSidebar")
            } else {
                app.navigationBars.buttons.firstMatch.tap()
            }
        }
        tap("sidebar.Trash")
        let archived = app.buttons["trash.note.Spare.md"].firstMatch
        XCTAssertTrue(archived.waitForExistence(timeout: 6))
        capture("Deleted note in Trash")
        archived.tap()
        let preview = app.descendants(matching: .any)["trash.preview"].firstMatch
        XCTAssertTrue(preview.waitForExistence(timeout: 6))
        XCTAssertFalse(app.textViews["note-text"].firstMatch.exists)
        capture("Read only Markdown")
        tap("trash.delete")
        tap("Cancel")
        XCTAssertTrue(preview.exists)
        tap("trash.restore")
        XCTAssertTrue(archived.waitForNonExistence(timeout: 6))
        tap("trash.all")
        XCTAssertTrue(row.waitForExistence(timeout: 6))
        capture("Restored without replacement")
    }

    private func tap(_ id: String) {
        let button = app.buttons[id].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 5), id)
        button.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
