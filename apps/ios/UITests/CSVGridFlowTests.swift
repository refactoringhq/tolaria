import XCTest

/// Use the disposable Budget.csv from Parity/Verification.md.
@MainActor
final class CSVGridFlowTests: XCTestCase {
    let app = XCUIApplication()

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    }

    override func tearDownWithError() throws { app.terminate() }

    func testRecalculateThenReopenTheOriginalFormulasInTheRawEditor() throws {
        try openBudget()
        let current = try XCTUnwrap(button("file.csv.B2").value as? String)
        try XCTSkipUnless(["24", "25"].contains(current), "Requires the disposable Budget.csv data")
        let updated = current == "24" ? "25" : "24"
        button("file.csv.B4").tap()
        capture("Budget and selected formula")
        button("file.csv.edit").tap()
        _ = button("file.save")
        button("file.csv.B2").tap()
        let field = app.descendants(matching: .any)["file.csv.value"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        field.tap()
        field.typeKey("a", modifierFlags: .command)
        field.typeText(updated)
        XCTAssertFalse(button("file.save").isEnabled)
        button("file.csv.set").tap()
        assertValue("file.csv.B4", updated == "25" ? "43" : "42")
        assertValue("file.csv.C4", updated == "25" ? "86" : "84")
        capture("Recalculated budget before save")
        button("file.save").tap()
        XCTAssertTrue(app.buttons["file.save"].firstMatch.waitForNonExistence(timeout: 6))
        app.terminate()

        try openBudget()
        XCTAssertEqual(button("file.csv.B2").value as? String, updated)
        button("file.csv.edit").tap()
        button("file.csv.raw").tap()
        let raw = app.textViews["file.editor"].firstMatch
        XCTAssertTrue(raw.waitForExistence(timeout: 5))
        let expected = "Item,Cost,Qty\nTickets,\(updated),2\nLunch,18,2\nTotal,=SUM(B2:B3),=B4*C2\n"
        XCTAssertEqual(raw.value as? String, expected)
        capture("Saved CSV contains original formulas")
    }

    func testFormatRangeAndAppendColumnWithoutRewritingFormulas() throws {
        try openBudget()
        let current = try XCTUnwrap(button("file.csv.B2").value as? String)
        try XCTSkipUnless(["24", "25"].contains(current), "Requires the disposable Budget.csv data")
        button("file.csv.B4").tap()
        button("file.csv.edit").tap()
        button("file.csv.range").tap()
        button("file.csv.B2").tap()
        button("file.csv.format").tap()
        button("Currency (USD)").tap()
        assertValue("file.csv.B4", current == "25" ? "$43.00" : "$42.00")
        assertValue("file.csv.B2", "$\(current).00")
        XCTAssertFalse(button("file.save").isEnabled)
        capture("Range preview leaves the CSV clean")
        button("file.csv.addColumn").tap()
        XCTAssertTrue(button("file.csv.D4").isSelected)
        XCTAssertTrue(button("file.csv.D4").isHittable)
        XCTAssertTrue(button("file.save").isEnabled)
        capture("New trailing column on the selected row")
        button("file.csv.raw").tap()
        let raw = app.textViews["file.editor"].firstMatch
        XCTAssertTrue(raw.waitForExistence(timeout: 5))
        let expected = "Item,Cost,Qty,\nTickets,\(current),2,\nLunch,18,2,\nTotal,=SUM(B2:B3),=B4*C2,\n"
        XCTAssertEqual(raw.value as? String, expected)
        app.navigationBars.buttons["Cancel"].firstMatch.tap()
        button("Discard").tap()
        XCTAssertTrue(app.buttons["file.save"].firstMatch.waitForNonExistence(timeout: 6))
        XCTAssertFalse(app.buttons["file.csv.D4"].firstMatch.exists)
    }

    func testBackgroundingWithAnUnsetCellDoesNotSaveAPartialBudget() throws {
        try openBudget()
        let current = try XCTUnwrap(button("file.csv.B2").value as? String)
        try XCTSkipUnless(["24", "25"].contains(current), "Requires the disposable Budget.csv data")
        button("file.csv.B2").tap()
        button("file.csv.edit").tap()
        let field = app.descendants(matching: .any)["file.csv.value"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        field.tap()
        field.typeKey("a", modifierFlags: .command)
        field.typeText("37")
        button("file.csv.set").tap()
        button("file.csv.B3").tap()
        field.tap()
        field.typeKey("a", modifierFlags: .command)
        field.typeText("59")
        XCTAssertFalse(button("file.save").isEnabled)
        XCUIDevice.shared.press(.home)
        XCTAssertTrue(app.wait(for: .runningBackground, timeout: 6) || app.state == .runningBackgroundSuspended)
        app.activate()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 6))
        XCTAssertEqual(field.value as? String, "59")
        XCTAssertFalse(button("file.save").isEnabled)
        app.navigationBars.buttons["Cancel"].firstMatch.tap()
        button("Discard").tap()
        XCTAssertTrue(app.buttons["file.save"].firstMatch.waitForNonExistence(timeout: 6))
        app.terminate()
        try openBudget()
        XCTAssertEqual(button("file.csv.B2").value as? String, current)
        XCTAssertEqual(button("file.csv.B3").value as? String, "18")
    }

    private func assertValue(_ id: String, _ expected: String) {
        let control = button(id)
        let predicate = NSPredicate(format: "value == %@", expected)
        let ready = XCTNSPredicateExpectation(predicate: predicate, object: control)
        XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 5), .completed, id)
    }

    private func openBudget() throws {
        app.launch()
        button("library.search", timeout: 15).tap()
        let search = app.searchFields["Search notes"].firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 6))
        search.typeText("Budget.csv")
        let asset = NSPredicate(format: "label CONTAINS 'Budget.csv' AND NOT (identifier BEGINSWITH 'note.')")
        let row = app.buttons.matching(asset).firstMatch
        try XCTSkipUnless(row.waitForExistence(timeout: 5), "Requires the disposable Budget.csv fixture")
        row.tap()
    }

    private func button(_ key: String, timeout: TimeInterval = 5) -> XCUIElement {
        let control = app.buttons[key].firstMatch
        XCTAssertTrue(control.waitForExistence(timeout: timeout), key)
        return control
    }

    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
