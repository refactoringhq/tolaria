import XCTest

/// Use the disposable Personal sample with Launch meeting and Launch plan linked both ways.
@MainActor
final class InspectorBacklinkTests: XCTestCase {
    private let app = XCUIApplication()

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
    }

    func testOnlyExplicitRelationshipsAppearInProperties() {
        inspect("Work/Launch meeting.md")
        let unlink = app.buttons["inspector.relationship.unlink"].firstMatch
        XCTAssertTrue(unlink.waitForExistence(timeout: 5))
        let add = app.buttons["Add"].firstMatch
        XCTAssertTrue(add.waitForExistence(timeout: 5))
        capture("Meeting properties")
        XCTAssertFalse(app.staticTexts["Backlinks · 1"].exists)
        XCTAssertFalse(app.staticTexts["Links in this note · 1"].exists)
        XCTAssertFalse(app.buttons["inspector.backlink.Work/Launch plan.md"].exists)
        XCTAssertEqual(unlink.label, "Remove")
        XCTAssertFalse(app.buttons["inspector.relationship.edit"].firstMatch.exists)
        XCTAssertGreaterThanOrEqual(unlink.frame.height, 43.99)
        XCTAssertEqual(add.frame.midY - unlink.frame.midY, 45, accuracy: 3)
        let project = app.buttons["inspector.relationship.open.Work/Launch plan.md"].firstMatch
        XCTAssertTrue(project.isHittable)
        project.tap()
        let close = app.buttons["inspector.close"].firstMatch
        XCTAssertTrue(close.waitForNonExistence(timeout: 5))
        let file = app.buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(file.wait(for: \.label, toEqual: "Launch plan.md", timeout: 7))
        capture("Opened the related project")
    }

    func testUnlinkedNoteOmitsEmptyReferences() {
        inspect("Travel/Dolomites in July.md")
        capture("No incoming links")
        XCTAssertFalse(app.staticTexts["No other notes link here yet."].exists)
        XCTAssertFalse(app.staticTexts["Backlinks · 0"].exists)
        app.buttons["inspector.close"].firstMatch.tap()
        let file = app.buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(file.wait(for: \.label, toEqual: "Dolomites in July.md", timeout: 5))
    }

    func testReplaceOneRelationshipAndReopenTheMeeting() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_ISOLATED_RELATIONSHIP"] == "1",
                          "Requires a fresh disposable Personal vault for each test run")
        let path = "Work/Launch meeting.md"
        inspect(path)
        let unlink = app.buttons["inspector.relationship.unlink"].firstMatch
        capture("Original meeting link")
        XCTAssertTrue(unlink.waitForExistence(timeout: 4))
        XCTAssertEqual(unlink.value as? String, "Launch plan")
        XCTAssertGreaterThanOrEqual(unlink.frame.height, 43.99)
        editLink()
        let current = app.buttons["inspector.target.Work/Launch plan.md"].firstMatch
        XCTAssertTrue(current.waitForExistence(timeout: 4))
        XCTAssertTrue(current.isSelected)
        XCTAssertFalse(current.isEnabled)
        XCTAssertFalse(app.buttons["inspector.target." + path].exists)
        XCTAssertFalse(app.textFields["inspector.relationship.key"].exists)
        XCTAssertTrue(app.buttons["inspector.relationship.remove"].firstMatch.isHittable)
        capture("Choose a relationship")
        app.navigationBars["Belongs to"].buttons.firstMatch.tap()
        capture("Back to the original link")
        XCTAssertTrue(unlink.waitForExistence(timeout: 5))
        XCTAssertEqual(unlink.value as? String, "Launch plan")
        editLink()
        let search = app.textFields["inspector.relationship.target"].firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 5))
        search.tap()
        search.typeText("Dolomites")
        let travel = app.buttons["inspector.target.Travel/Dolomites in July.md"].firstMatch
        XCTAssertTrue(travel.waitForExistence(timeout: 4))
        capture("Filtered relationship")
        travel.tap()
        XCTAssertTrue(unlink.waitForExistence(timeout: 6))
        XCTAssertEqual(unlink.value as? String, "Travel/Dolomites in July")
        capture("Changed meeting link")
        app.buttons["inspector.close"].firstMatch.tap()
        XCUIDevice.shared.press(.home)
        app.terminate()
        app.launch()
        inspect(path)
        XCTAssertTrue(unlink.waitForExistence(timeout: 5))
        XCTAssertEqual(unlink.value as? String, "Travel/Dolomites in July")
        capture("Meeting link after restart")
    }

    private func editLink() {
        let project = app.buttons["inspector.relationship.open.Work/Launch plan.md"].firstMatch
        project.press(forDuration: 0.9)
        let edit = app.buttons["Edit"].firstMatch
        XCTAssertTrue(edit.waitForExistence(timeout: 5))
        edit.tap()
    }

    /// The disposable sample links Launch plan (Type), Atlas (emoji), and Orbit (custom Phosphor).
    func testRemoveMiddleRelationshipAndKeepTheOtherTargets() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_ICON_FIXTURE"] == "1")
        let path = "Work/Launch meeting.md"
        inspect(path)
        let add = app.buttons["Add"].firstMatch
        let remove = app.buttons.matching(identifier: "inspector.relationship.unlink")
        capture("Three relationship icons")
        XCTAssertEqual(remove.count, 3)
        let middle = remove.element(boundBy: 1)
        XCTAssertEqual(middle.value as? String, "Atlas")
        XCTAssertTrue(add.isHittable)
        let topic = app.buttons["inspector.edit.topic"].firstMatch
        let type = app.buttons["inspector.type"].firstMatch
        XCTAssertEqual(topic.frame.minX, type.frame.minX, accuracy: 1)
        XCTAssertEqual(add.frame.minX, type.frame.minX, accuracy: 1)
        middle.tap()
        let atlas = app.buttons["inspector.relationship.open.Work/Atlas.md"].firstMatch
        XCTAssertTrue(atlas.waitForNonExistence(timeout: 6))
        XCTAssertEqual(remove.count, 2)
        capture("Removed only Atlas")
        app.terminate()
        app.launch()
        inspect(path)
        XCTAssertEqual(remove.count, 2)
        XCTAssertEqual(remove.element(boundBy: 0).value as? String, "Launch plan")
        XCTAssertEqual(remove.element(boundBy: 1).value as? String, "Orbit")
        capture("Surviving links")
        add.tap()
        let available = app.buttons["inspector.target.Work/Atlas.md"].firstMatch
        XCTAssertTrue(available.waitForExistence(timeout: 6))
        XCTAssertTrue(available.isEnabled)
        capture("Atlas remains available")
    }

    private func inspect(_ path: String) {
        let row = app.buttons["note." + path].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 15))
        row.tap()
        let properties = app.buttons["note.properties"].firstMatch
        XCTAssertTrue(properties.waitForExistence(timeout: 8))
        properties.tap()
        XCTAssertTrue(app.buttons["inspector.close"].firstMatch.waitForExistence(timeout: 6))
        if UIDevice.current.userInterfaceIdiom == .phone {
            let expand = app.buttons["inspector.resize"].firstMatch
            expand.tap()
            XCTAssertTrue(expand.wait(for: \.label, toEqual: "Collapse properties", timeout: 6))
        }
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
