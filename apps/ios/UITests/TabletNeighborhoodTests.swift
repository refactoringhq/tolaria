import XCTest

@MainActor
final class TabletNeighborhoodTests: XCTestCase {
    let app = XCUIApplication()
    private var device: XCUIDevice { .shared }
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var compose: XCUIElement { app.buttons["library.compose"].firstMatch }

    override func setUpWithError() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad)
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    }

    func testOpenNeighborhoodRevealsListAndRetainsEditor() throws {
        let previous = device.orientation
        defer { device.orientation = previous }
        device.orientation = .landscapeLeft
        app.launch()
        let title = "Island " + UUID().uuidString.prefix(6)
        let filename = write(title)
        let body = try XCTUnwrap(editor.value as? String)
        tap("tablet.toggleList")
        XCTAssertFalse(compose.isHittable)
        capture("Editor only")
        tap("note.more")
        action("Navigation")
        action("Open note's neighborhood")
        assertSelected(title, filename: filename, body: body)
        capture("Neighborhood from editor")
        tap("Go Back")
        XCTAssertEqual(editor.value as? String, body)
        tap("Go Forward")
        assertSelected(title, filename: filename, body: body)
        capture("Forward to neighborhood")
    }

    func testAbandoningAnEmptySourceDoesNotStrandItsReplacement() {
        let previous = device.orientation
        defer { device.orientation = previous }
        device.orientation = .landscapeLeft
        app.launch()
        tap("library.compose")
        tap("note.done")
        tap("note.more")
        action("Navigation")
        action("Open note's neighborhood")
        let title = "River " + UUID().uuidString.prefix(6)
        let filename = write(title)
        capture("Replaced untouched source")
        XCTAssertTrue(app.navigationBars["All Notes"].firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["note." + filename].firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue((editor.value as? String)?.contains(title) == true)
    }

    func testComposeFollowsTheRenamedNeighborhood() {
        app.launchEnvironment["TOLARIA_DELAY_AUTO_NAME"] = "1"
        app.launchEnvironment["TOLARIA_NAME_IN_NEIGHBORHOOD"] = "1"
        app.launch()
        let title = "River " + UUID().uuidString.prefix(6)
        let original = write(title)
        tap("note.more")
        action("Navigation")
        action("Open note's neighborhood")
        XCTAssertTrue(app.navigationBars[title].firstMatch.waitForExistence(timeout: 5))
        let filename = app.buttons["editor-filename-action"].firstMatch
        XCTAssertEqual(filename.label, original)
        XCTAssertTrue(filename.wait(for: \.isEnabled, toEqual: false, timeout: 14))
        capture("Naming the neighborhood")
        compose.tap()
        let empty = NSPredicate(format: "NOT (value CONTAINS %@)", title)
        let opened = XCTNSPredicateExpectation(predicate: empty, object: editor)
        XCTAssertEqual(XCTWaiter.wait(for: [opened], timeout: 7), .completed)
        XCTAssertTrue(app.buttons["Bold"].firstMatch.waitForExistence(timeout: 6))
        capture("New draft after naming")
    }

    func testFavoriteOpensBesideItsNeighborhoodInOneVisit() throws {
        let previous = device.orientation
        defer { device.orientation = previous }
        device.orientation = .landscapeLeft
        app.launch()
        let title = "Harbor " + UUID().uuidString.prefix(6)
        let filename = write(title)
        let body = try XCTUnwrap(editor.value as? String)
        tap("tablet.toggleList")
        tap("Add to Favorites")
        tap("tablet.toggleList")
        let secondFile = write(title, suffix: " (second copy)")
        let second = try XCTUnwrap(editor.value as? String)
        XCTAssertNotEqual(filename, secondFile)
        tap("tablet.toggleSidebar")
        tap(title)
        assertSelected(title, filename: filename, body: body)
        capture("Favorite from sidebar")
        history("Go Back")
        waitForFile(secondFile)
        XCTAssertEqual(editor.value as? String, second)
        capture("Back to second note")
        history("Go Forward")
        assertSelected(title, filename: filename, body: body)
        tap("tablet.toggleList")
        tap("Remove from Favorites")
    }

    private func history(_ label: String) {
        let control = app.buttons[label].firstMatch
        if control.exists && control.isHittable {
            tap(label)
        } else {
            tap("note.more")
            action("Navigation")
            action(label)
        }
    }

    private func write(_ title: String, suffix: String = "") -> String {
        tap("library.compose")
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        editor.typeText(title + "\nDetails of " + title + suffix)
        tap("note.done")
        let name = app.buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(name.waitForExistence(timeout: 5))
        return name.label
    }

    private func waitForFile(_ filename: String) {
        let control = app.buttons["editor-filename-action"].firstMatch
        let expected = NSPredicate(format: "label == %@", filename)
        let loaded = XCTNSPredicateExpectation(predicate: expected, object: control)
        XCTAssertEqual(XCTWaiter.wait(for: [loaded], timeout: 5), .completed, filename)
    }

    private func assertSelected(_ title: String, filename: String, body: String) {
        waitForFile(filename)
        XCTAssertTrue(compose.waitForExistence(timeout: 5))
        XCTAssertTrue(compose.isHittable)
        XCTAssertTrue(editor.waitForExistence(timeout: 5))
        XCTAssertEqual(editor.value as? String, body)
        XCTAssertTrue(app.navigationBars[title].firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["note." + filename].firstMatch.waitForExistence(timeout: 5))
    }

    private func tap(_ id: String) {
        let button = app.buttons[id].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 10), id)
        XCTAssertTrue(button.isHittable, id)
        button.tap()
    }

    private func action(_ label: String) {
        let predicate = NSPredicate(format: "label == %@", label)
        let target = app.descendants(matching: .any).matching(predicate).firstMatch
        XCTAssertTrue(target.waitForExistence(timeout: 6), label)
        target.tap()
    }

    private func capture(_ name: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }
}
