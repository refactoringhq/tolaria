import XCTest

@MainActor
final class TabletSelectionTests: XCTestCase {
    let app = XCUIApplication()
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var filename: XCUIElement { app.buttons["editor-filename-action"].firstMatch }

    override func setUpWithError() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad)
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    }

    func testCreateFromArchiveRevealsTheNoteAndCanGoBack() {
        launch()
        if !app.buttons["sidebar.Archive"].firstMatch.isHittable { tap("tablet.toggleSidebar") }
        tap("sidebar.Archive")
        XCTAssertTrue(heading("Archive").waitForExistence(timeout: 7))
        let file = write("Tide")
        capture("New note beside its collection")
        XCTAssertTrue(heading("Inbox").waitForExistence(timeout: 5))
        XCTAssertTrue(row(file).waitForExistence(timeout: 5))
        XCTAssertTrue(row(file).isHittable)
        let back = app.buttons["Go Back"].firstMatch
        if back.exists && back.isHittable {
            back.tap()
        } else {
            tap("note.more")
            action("Navigation")
            action("Go Back")
        }
        XCTAssertTrue(heading("Archive").waitForExistence(timeout: 6))
        XCTAssertFalse(row(file).exists)
        capture("Back to Archive")
    }

    func testOrganizeOpensFirstRemainingNoteInInbox() {
        launch()
        let changed = setAdvance(true)
        defer { if changed { setAdvance(false) } }
        let next = write("Lagoon")
        let current = write("Reef")
        organize(current)
        assertAdvanced(from: current, to: next)
    }

    func testFilingWithAdvanceOffLeavesTheFiledNoteOpen() {
        launch()
        let changed = setAdvance(false)
        defer { if changed { setAdvance(true) } }
        let other = write("Gull")
        let current = write("Shearwater")
        organize(current)
        XCTAssertTrue(row(current).waitForNonExistence(timeout: 7))
        XCTAssertTrue(row(other).exists)
        XCTAssertEqual(filename.label, current)
        capture("Kept filed note open")
    }

    func testCreatingBelowFirstPageInTitleOrderRevealsTheNewRow() {
        launch()
        tap("library.more")
        action("Title")
        let file = write("Zephyr")
        capture("New note in title order")
        XCTAssertTrue(row(file).waitForExistence(timeout: 7))
        XCTAssertTrue(row(file).isHittable)
        XCTAssertEqual(filename.label, file)
    }

    func testOrganizingAnotherRowKeepsTheActiveEditor() {
        launch()
        let changed = setAdvance(true)
        defer { if changed { setAdvance(false) } }
        let current = write("Vine")
        let middle = write("Birch")
        let other = write("Moss")
        row(current).tap()
        let expected = NSPredicate(format: "label == %@", current)
        let opened = XCTNSPredicateExpectation(predicate: expected, object: filename)
        XCTAssertEqual(XCTWaiter.wait(for: [opened], timeout: 6), .completed)
        organize(other, active: current)
        XCTAssertTrue(row(middle).exists)
        XCTAssertTrue(row(other).waitForNonExistence(timeout: 7))
        XCTAssertEqual(filename.label, current)
        capture("Organized a different row")
    }

    func testFailedOrganizeRetainsEditorUntilSuccessfulRetry() {
        app.launchEnvironment["TOLARIA_FAIL_FIRST_FLAG_WRITE"] = "1"
        launch()
        let changed = setAdvance(true)
        defer { if changed { setAdvance(false) } }
        let next = write("Fog")
        let current = write("Rain")
        organize(current)
        let retry = app.alerts.buttons["Retry"].firstMatch
        XCTAssertTrue(retry.waitForExistence(timeout: 6))
        capture("Failed organize retains note")
        XCTAssertEqual(filename.label, current)
        XCTAssertTrue(row(current).exists)
        retry.tap()
        assertAdvanced(from: current, to: next)
    }

    @discardableResult
    private func setAdvance(_ enabled: Bool) -> Bool {
        let gear = app.buttons["sidebar.settings"].firstMatch
        if !gear.isHittable { tap("tablet.toggleSidebar") }
        XCTAssertTrue(gear.wait(for: \.isHittable, toEqual: true, timeout: 5))
        gear.tap()
        let settings = app.navigationBars["Settings"].firstMatch
        XCTAssertTrue(settings.waitForExistence(timeout: 5))
        let link = app.buttons["settings.writingWorkflow"].firstMatch
        for _ in 0..<4 where !link.isHittable { app.swipeUp() }
        XCTAssertTrue(link.isHittable)
        link.tap()
        let control = app.switches["settings.advanceAfterFiling"].firstMatch
        XCTAssertTrue(control.wait(for: \.isHittable, toEqual: true, timeout: 5))
        let desired = enabled ? "1" : "0"
        let changed = (control.value as? String) != desired
        if changed {
            control.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
            let update = XCTNSPredicateExpectation(predicate: NSPredicate(format: "value == %@", desired),
                                                   object: control)
            XCTAssertEqual(XCTWaiter.wait(for: [update], timeout: 5), .completed)
        }
        capture("Writing workflow")
        app.navigationBars["Writing workflow"].buttons.firstMatch.tap()
        XCTAssertTrue(settings.waitForExistence(timeout: 5))
        settings.buttons["Done"].firstMatch.tap()
        XCTAssertTrue(settings.waitForNonExistence(timeout: 5))
        return changed
    }

    private func heading(_ title: String) -> XCUIElement {
        let header = app.navigationBars.containing(.button, identifier: "library.more").firstMatch
        return header.descendants(matching: .any).matching(NSPredicate(
            format: "label BEGINSWITH %@ AND elementType != %d", title, XCUIElement.ElementType.button.rawValue
        )).firstMatch
    }

    private func launch() {
        app.launch()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 20))
        XCTAssertTrue(heading("Inbox").waitForExistence(timeout: 5))
    }

    private func write(_ prefix: String) -> String {
        tap("library.compose")
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        let title = prefix + " " + UUID().uuidString.prefix(6)
        editor.typeText(title)
        tap("note.done")
        XCTAssertTrue(filename.waitForExistence(timeout: 6))
        XCTAssertTrue((editor.value as? String)?.contains(title) == true)
        return filename.label
    }

    private func row(_ file: String) -> XCUIElement {
        app.buttons["note." + file].firstMatch
    }

    private func organize(_ file: String, active: String? = nil) {
        XCTAssertTrue(row(file).waitForExistence(timeout: 6))
        XCTAssertEqual(filename.label, active ?? file)
        capture("Inbox before organizing")
        app.fileInboxNote(row(file))
    }

    private func assertAdvanced(from file: String, to next: String) {
        XCTAssertTrue(row(file).waitForNonExistence(timeout: 7))
        capture("Inbox after organizing")
        let predicate = NSPredicate(format: "label == %@", next)
        let opened = XCTNSPredicateExpectation(predicate: predicate, object: filename)
        XCTAssertEqual(XCTWaiter.wait(for: [opened], timeout: 5), .completed, filename.label)
        XCTAssertTrue(row(next).isHittable)
    }

    private func tap(_ id: String) {
        let control = app.buttons[id].firstMatch
        XCTAssertTrue(control.waitForExistence(timeout: 10), id)
        control.tap()
    }

    private func action(_ label: String) {
        let predicate = NSPredicate(format: "label == %@", label)
        let target = app.descendants(matching: .any).matching(predicate).firstMatch
        XCTAssertTrue(target.waitForExistence(timeout: 6), label)
        target.tap()
    }

    private func capture(_ name: String) {
        let image = XCTAttachment(screenshot: app.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }
}
