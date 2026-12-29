import XCTest

@MainActor
final class TabletListSpaceTests: XCTestCase {
    let app = XCUIApplication()
    private var field: XCUIElement { app.textViews["note-text"].firstMatch }
    private var search: XCUIElement { app.buttons["library.search"].firstMatch }
    private var compose: XCUIElement { app.buttons["library.compose"].firstMatch }
    private var bold: XCUIElement { app.buttons["Bold"].firstMatch }
    private var note: XCUIElement { app.buttons["note.Harbor.md"].firstMatch }

    private func startEditing(_ row: XCUIElement) throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad)
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_TABLET_LIST"] == "1",
                          "Requires a disposable Inbox with Harbor at the top and the software keyboard")
        continueAfterFailure = false
        if app.state != .notRunning { app.terminate() }
        XCUIDevice.shared.orientation = .portrait
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US",
                               "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]
        app.launch()
        XCTAssertTrue(row.wait(for: \.isHittable, toEqual: true, timeout: 12))
        row.tap()
        XCTAssertTrue(field.waitForExistence(timeout: 7))
        capture("Full height")
        field.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.3)).tap()
        let tip = NSPredicate(format: "label CONTAINS %@", "sliding your finger across the letters")
        if app.staticTexts.matching(tip).firstMatch.waitForExistence(timeout: 3) {
            app.buttons["Continue"].firstMatch.tap()
        }
        XCTAssertTrue(bold.wait(for: \.isHittable, toEqual: true, timeout: 7))
        capture("Portrait with keyboard")
        XCUIDevice.shared.orientation = .landscapeLeft
        XCTAssertTrue(bold.wait(for: \.isHittable, toEqual: true, timeout: 7))
        capture("Landscape with keyboard")
    }

    func testTitleAndActionsFitAboveKeyboard() throws {
        defer { XCUIDevice.shared.orientation = .portrait }
        try startEditing(note)
        XCTAssertTrue(app.keyboards.firstMatch.exists)
        XCTAssertTrue(search.isHittable && compose.isHittable)
        let visible = unobstructedBottom - note.frame.minY
        print("First note", note.frame, "search", search.frame, "compose", compose.frame, "space", visible)
        XCTAssertGreaterThanOrEqual(visible, 80, "Leave the first large title and its padding clear of Search")
        XCTAssertTrue(note.isHittable)
        XCTAssertLessThanOrEqual(max(search.frame.maxY, compose.frame.maxY), bold.frame.minY)
        app.buttons["note.done"].firstMatch.tap()
        XCTAssertTrue(bold.waitForNonExistence(timeout: 5))
        capture("Landscape restored")
        XCTAssertTrue(note.isHittable && search.isHittable && compose.isHittable)
        XCTAssertGreaterThan(search.frame.minY, note.frame.minY)
    }

    private var unobstructedBottom: CGFloat {
        var bottom = bold.frame.minY
        for control in [search, compose] where control.frame.maxY > note.frame.minY {
            bottom = min(bottom, control.frame.minY)
        }
        return bottom
    }

    func testOpenTopNoteAfterReturningFromSearch() throws {
        defer { XCUIDevice.shared.orientation = .portrait }
        try startEditing(app.buttons["note.Launch meeting 493.md"].firstMatch)
        let original = try XCTUnwrap(field.value as? String)
        XCTAssertTrue(original.contains("Launch meeting"))
        search.tap()
        let query = app.searchFields["Search notes"].firstMatch
        XCTAssertTrue(query.waitForExistence(timeout: 7))
        query.typeText("Harbor")
        capture("Search over meeting")
        app.buttons["Cancel"].firstMatch.tap()
        XCTAssertTrue(query.waitForNonExistence(timeout: 6))
        XCTAssertTrue(bold.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCTAssertEqual(field.value as? String, original)
        capture("Return from search")
        XCTAssertTrue(note.isHittable)
        // Compare both frames in the app's landscape coordinates before tapping the visible title.
        let title = CGVector(dx: 120, dy: 42)
        XCTAssertLessThan(note.frame.minY + title.dy, unobstructedBottom)
        note.coordinate(withNormalizedOffset: .zero).withOffset(title).tap()
        let opened = NSPredicate(format: "value CONTAINS %@", "Read the meeting notes.")
        let ready = XCTNSPredicateExpectation(predicate: opened, object: field)
        XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 6), .completed)
        capture("Opened the first note")
    }

    func testNewNoteAtLargestSizeOpensAnEmptyEditor() throws {
        defer { XCUIDevice.shared.orientation = .portrait }
        try startEditing(note)
        XCTAssertTrue(compose.isHittable)
        compose.tap()
        let empty = NSPredicate(format: "NOT (value CONTAINS %@)", "Harbor")
        let opened = XCTNSPredicateExpectation(predicate: empty, object: field)
        XCTAssertEqual(XCTWaiter.wait(for: [opened], timeout: 7), .completed)
        let body = try XCTUnwrap(field.value as? String)
        XCTAssertTrue(body.allSatisfy { $0 == "#" || $0.isWhitespace })
        XCTAssertTrue(field.isHittable && bold.isHittable)
        capture("New note above keyboard")
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
