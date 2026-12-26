import XCTest

@MainActor
final class NoteMenuTests: XCTestCase {
    let app = XCUIApplication()

    func testNoteMenuShowsDeleteAndSeparatesFileActionsFromSharing() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let notes = NSPredicate(format: "identifier BEGINSWITH 'note.' AND identifier ENDSWITH '.md'")
        let row = app.buttons.matching(notes).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 20))
        row.tap()
        let more = app.buttons["note.more"].firstMatch
        XCTAssertTrue(more.waitForExistence(timeout: 6))
        more.tap()
        let remove = app.buttons["Delete Note"].firstMatch
        XCTAssertTrue(remove.waitForExistence(timeout: 5))
        XCTAssertTrue(remove.isHittable)
        capture("Note actions")
        action("File").tap()
        XCTAssertTrue(action("Show in Files").waitForExistence(timeout: 5))
        capture("File actions")
        let away = app.coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0.91))
        away.tap()
        XCTAssertTrue(more.waitForExistence(timeout: 5))
        more.tap()
        let share = action("Share")
        XCTAssertTrue(share.waitForExistence(timeout: 5))
        share.tap()
        XCTAssertTrue(action("Export note as PDF").waitForExistence(timeout: 5))
        XCTAssertTrue(action("Share .md").exists)
        capture("Share actions")
    }

    private func action(_ label: String) -> XCUIElement {
        let titled = NSPredicate(format: "label == %@", label)
        return app.descendants(matching: .any).matching(titled).firstMatch
    }

    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
