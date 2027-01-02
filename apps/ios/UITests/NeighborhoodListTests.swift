import XCTest

@MainActor
final class NeighborhoodListTests: XCTestCase {
    let app = XCUIApplication()
    private var phone: Bool { UIDevice.current.userInterfaceIdiom == .phone }

    override func setUpWithError() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_NEIGHBORHOOD_FIXTURE"] == "1")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    }

    func testSortingAndFilteringKeepTheSourceAndRelationshipGroups() {
        let previous = XCUIDevice.shared.orientation
        defer { XCUIDevice.shared.orientation = previous }
        if !phone { XCUIDevice.shared.orientation = .landscapeLeft }
        app.launch()
        let source = row("Workshop")
        XCTAssertTrue(source.waitForExistence(timeout: 20))
        let original = source.frame
        capture("Inbox")
        source.tap()
        tap("note.more")
        action("Navigation")
        action("Open note's neighborhood")
        XCTAssertTrue(app.navigationBars["Workshop"].firstMatch.waitForExistence(timeout: 7))
        XCTAssertTrue(row("Recap").waitForExistence(timeout: 7))
        row("Recap").press(forDuration: 0.85)
        let close = app.buttons["preview.close"].firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["preview.select"].firstMatch.exists)
        close.tap()
        XCTAssertTrue(close.waitForNonExistence(timeout: 5))
        capture("Modified order")
        assertOrder(first: "Venue", second: "Agenda")
        sort("Title")
        capture("Title order")
        assertOrder(first: "Agenda", second: "Venue")
        XCTAssertEqual(source.frame.width, original.width, accuracy: 1)
        XCTAssertEqual(row("Agenda").frame.minX, original.minX, accuracy: 1)
        XCTAssertEqual(row("Venue").frame.width, original.width, accuracy: 1)
        checkFilter()
        sort("Modified")
        assertOrder(first: "Venue", second: "Agenda")
        row("Agenda").tap()
        let filename = app.buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(filename.wait(for: \.label, toEqual: "Agenda.md", timeout: 7))
        capture("Opened agenda")
        if phone {
            app.navigationBars.buttons.firstMatch.tap()
            XCTAssertTrue(source.waitForExistence(timeout: 7))
            assertOrder(first: "Venue", second: "Agenda")
        }
    }

    private func checkFilter() {
        tap("library.more")
        tap("library.filter")
        let field = app.textFields["library.filterField"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        field.typeText("venue")
        XCTAssertTrue(row("Agenda").waitForNonExistence(timeout: 5))
        XCTAssertTrue(row("Venue").exists)
        XCTAssertTrue(row("Workshop").exists)
        XCTAssertFalse(row("Recap").exists)
        capture("Filtered")
        tap("library.clearFilter")
        XCTAssertTrue(row("Recap").waitForExistence(timeout: 5))
        assertOrder(first: "Agenda", second: "Venue")
    }

    private func sort(_ name: String) {
        tap("library.more")
        action(name)
        XCTAssertTrue(app.buttons["library.more"].firstMatch.wait(for: \.isHittable, toEqual: true, timeout: 5))
    }

    private func assertOrder(first: String, second: String) {
        let positions = ["Workshop", first, second, "Recap"].map { row($0).frame.midY }
        XCTAssertEqual(positions, positions.sorted())
        XCTAssertEqual(Set(positions).count, 4)
        XCTAssertEqual(app.buttons.matching(identifier: "note.Venue.md").count, 1)
    }

    private func row(_ name: String) -> XCUIElement {
        app.buttons["note." + name + ".md"].firstMatch
    }

    private func tap(_ id: String) {
        let button = app.buttons[id].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 7), id)
        button.tap()
    }

    private func action(_ label: String) {
        let match = NSPredicate(format: "label == %@", label)
        let item = app.descendants(matching: .any).matching(match).firstMatch
        XCTAssertTrue(item.waitForExistence(timeout: 6), label)
        item.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
