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

    func testBacklinkOpensTheReferringDocumentAboveSuggestedFields() {
        inspect("Work/Launch meeting.md")
        let header = app.staticTexts["Backlinks · 1"].firstMatch
        let countAppeared = header.waitForExistence(timeout: 6)
        capture("Meeting references")
        XCTAssertTrue(countAppeared)
        let backlink = app.buttons["inspector.backlink.Work/Launch plan.md"].firstMatch
        XCTAssertTrue(backlink.isHittable)
        XCTAssertTrue(backlink.label.contains("Launch plan"))
        XCTAssertGreaterThanOrEqual(backlink.frame.height, 44)
        let relationship = app.buttons["inspector.relationship.remove"].firstMatch
        XCTAssertTrue(relationship.isHittable)
        XCTAssertLessThan(relationship.frame.maxY, header.frame.minY)
        XCTAssertLessThan(header.frame.maxY, backlink.frame.midY)
        let outgoing = app.staticTexts["Links in this note · 1"].firstMatch
        XCTAssertTrue(outgoing.waitForExistence(timeout: 5))
        XCTAssertLessThan(backlink.frame.maxY, outgoing.frame.minY)
        backlink.tap()
        let close = app.buttons["inspector.close"].firstMatch
        XCTAssertTrue(close.waitForNonExistence(timeout: 5))
        let file = app.buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(file.wait(for: \.label, toEqual: "Launch plan.md", timeout: 7))
        capture("Opened the referring project")
    }

    func testUnlinkedNoteShowsAnEmptyGroupWithoutCreatingALink() {
        inspect("Travel/Dolomites in July.md")
        let empty = app.staticTexts["No other notes link here yet."].firstMatch
        let appeared = empty.waitForExistence(timeout: 6)
        capture("No incoming links")
        XCTAssertTrue(appeared)
        XCTAssertTrue(app.staticTexts["Backlinks · 0"].firstMatch.exists)
        XCTAssertFalse(app.buttons["inspector.backlink.Work/Launch plan.md"].firstMatch.exists)
        app.buttons["inspector.close"].firstMatch.tap()
        let file = app.buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(file.wait(for: \.label, toEqual: "Dolomites in July.md", timeout: 5))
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
