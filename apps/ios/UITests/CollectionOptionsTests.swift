import XCTest

@MainActor
final class CollectionOptionsTests: XCTestCase {
    private let app = XCUIApplication()

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_WELCOME_TOUR"] = "0"
        app.launch()
        openOptions()
    }

    private func openOptions() {
        let more = item("library.more")
        XCTAssertTrue(more.wait(for: \.isHittable, toEqual: true, timeout: 15))
        more.tap()
        let organize = item("library.organize")
        XCTAssertTrue(organize.waitForExistence(timeout: 5))
        organize.tap()
        XCTAssertTrue(item("organize.filters").waitForExistence(timeout: 6))
    }

    func testOrganizeSwitchesFromListFieldsToBulkSelection() {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "Collection options"
        shot.lifetime = .keepAlways
        add(shot)
        item("organize.fields").tap()
        XCTAssertTrue(item("primaryList.fields").waitForExistence(timeout: 6))
        app.navigationBars.buttons["Cancel"].firstMatch.tap()
        let select = item("organize.select")
        XCTAssertTrue(select.wait(for: \.isHittable, toEqual: true, timeout: 6))
        select.tap()
        XCTAssertTrue(app.navigationBars.buttons["Done"].firstMatch.waitForExistence(timeout: 6))
        XCTAssertFalse(item("organize.filters").exists)
    }

    func testApplyFiltersOpensTheSameLocalSearchAndCancelClearsIt() {
        item("organize.filters").tap()
        let field = app.textFields["organize.query"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        field.tap()
        field.typeText("Review")
        item("organize.apply").tap()
        let filter = app.textFields["library.filterField"].firstMatch
        XCTAssertTrue(filter.waitForExistence(timeout: 6))
        XCTAssertEqual(filter.value as? String, "Review")
        item("library.clearFilter").tap()
        XCTAssertTrue(filter.waitForNonExistence(timeout: 6))
    }

    /// The disposable vault contains Books/Reading.base and at least one Markdown note.
    func testReopenedBaseStillNavigatesToItsOriginalNotes() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_BASES_FIXTURE"] == "1")
        let toggle = openBases()
        XCTAssertEqual(toggle.value as? String, "0")
        toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
        let reading = item("organize.base.Books/Reading.base")
        XCTAssertTrue(reading.wait(for: \.isHittable, toEqual: true, timeout: 15))
        app.terminate()
        app.launch()
        openOptions()
        XCTAssertEqual(openBases().value as? String, "1")
        XCTAssertTrue(reading.wait(for: \.isHittable, toEqual: true, timeout: 15))
        reading.tap()
        let row = app.markdownRows.firstMatch
        XCTAssertTrue(row.wait(for: \.isHittable, toEqual: true, timeout: 8))
        row.tap()
        XCTAssertTrue(app.textViews["note-text"].firstMatch.waitForExistence(timeout: 8))
    }

    func testOpeningEditHistoryShowsBothControlsAndTheTimelineOrEmptyState() {
        openWorkspaceOption("organize.history")
        XCTAssertTrue(item("organize.undo").waitForExistence(timeout: 6))
        XCTAssertTrue(item("organize.redo").exists)
        let rows = app.descendants(matching: .any)
            .matching(NSPredicate(format: "identifier IN %@", ["history.empty", "history.entry"]))
        XCTAssertTrue(rows.firstMatch.waitForExistence(timeout: 6))
        XCTAssertFalse(item("history.retry").exists)
    }

    private func openWorkspaceOption(_ identifier: String) {
        let link = item(identifier)
        if !link.isHittable {
            let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
            let end = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4))
            from.press(forDuration: 0.05, thenDragTo: end)
        }
        XCTAssertTrue(link.wait(for: \.isHittable, toEqual: true, timeout: 5))
        link.tap()
    }

    private func openBases() -> XCUIElement {
        openWorkspaceOption("organize.bases")
        let toggle = app.switches["organize.enableBases"].firstMatch
        XCTAssertTrue(toggle.wait(for: \.isHittable, toEqual: true, timeout: 6))
        return toggle
    }

    private func item(_ identifier: String) -> XCUIElement {
        app.descendants(matching: .any)[identifier].firstMatch
    }
}
