import XCTest

/// A disposable Work/Old draft.md has an H1 of North Star and a different frontmatter title.
@MainActor
final class InspectorFilenameTests: XCTestCase {
    let app = XCUIApplication()
    private var filename: XCUIElement { app.buttons["inspector.filename"].firstMatch }
    private var field: XCUIElement { app.textFields["file.name"].firstMatch }
    private var automatic: XCUIElement { app.buttons["inspector.filename.match"].firstMatch }

    func testCancelManualRenameAndMatchTheFirstHeading() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_ICON_FIXTURE"] == "1")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        open("Old draft.md")
        let heading = app.buttons["inspector.filename.useHeading"].firstMatch
        XCTAssertTrue(heading.wait(for: \.isHittable, toEqual: true, timeout: 5))
        XCTAssertGreaterThanOrEqual(heading.frame.minY, filename.frame.maxY - 1)
        XCTAssertLessThan(heading.frame.height, filename.frame.height)
        capture("Filename and first heading")
        filename.tap()
        changeName("Launch plan.md")
        let save = app.buttons["file.confirmName"].firstMatch
        XCTAssertFalse(save.isEnabled)
        capture("Occupied name")
        app.buttons["Cancel"].firstMatch.tap()
        check("Old draft.md")
        filename.tap()
        changeName("Field day")
        save.tap()
        check("Field day.md")
        capture("Manual filename")
        filename.tap()
        XCTAssertTrue(automatic.waitForExistence(timeout: 5))
        capture("Match first heading")
        automatic.tap()
        check("north-star.md")
        app.terminate()
        open("north-star.md")
        capture("Reopened filename")
        filename.tap()
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        XCTAssertFalse(automatic.exists)
    }

    func testRenamingAnApostropheFilenameKeepsTheRelationshipAfterRelaunch() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_QUOTED_FIXTURE"] == "1",
                          "Requires a disposable Work folder with Review and O'Brien")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        open("O'Brien.md")
        filename.tap()
        changeName("Launch brief")
        app.buttons["file.confirmName"].firstMatch.tap()
        check("Launch brief.md")
        capture("Renamed brief")
        app.terminate()
        open("Review.md")
        let target = app.buttons["inspector.relationship.open.Work/Launch brief.md"].firstMatch
        let found = target.waitForExistence(timeout: 5)
        capture("Review after relaunch")
        XCTAssertTrue(found)
        target.tap()
        let title = app.buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(title.wait(for: \.label, toEqual: "Launch brief.md", timeout: 7))
        capture("Opened the original brief")
    }

    func testRenameRetainsLongExtensionAndCaret() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_ICON_FIXTURE"] == "1")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        open("Atlas.v2.markdown")
        filename.tap()
        changeName("Field.v2")
        field.typeKey(.leftArrow, modifierFlags: [])
        field.typeKey("0", modifierFlags: [])
        XCTAssertEqual(field.value as? String, "Field.v02")
        app.buttons["file.confirmName"].firstMatch.tap()
        check("Field.v02.markdown")
        app.terminate()
        open("Field.v02.markdown")
        capture("Long extension after relaunch")
    }

    private func open(_ name: String) {
        app.launch()
        let row = app.buttons["note.Work/" + name].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 18))
        row.tap()
        let properties = app.buttons["note.properties"].firstMatch
        XCTAssertTrue(properties.waitForExistence(timeout: 8))
        properties.tap()
        check(name)
    }

    private func check(_ name: String) {
        XCTAssertTrue(filename.waitForExistence(timeout: 8))
        let condition = NSPredicate(format: "value == %@", name)
        let changed = XCTNSPredicateExpectation(predicate: condition, object: filename)
        XCTAssertEqual(XCTWaiter.wait(for: [changed], timeout: 7), .completed, name)
    }

    private func changeName(_ name: String) {
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        capture("Filename ready for typing")
        field.typeText(name)
        capture("Typed filename")
        XCTAssertEqual(field.value as? String, name)
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
