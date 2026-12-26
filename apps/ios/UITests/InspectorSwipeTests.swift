import XCTest

@MainActor
final class InspectorSwipeTests: XCTestCase {
    let app = XCUIApplication()

    func testSwipeClosesOnlyTheOverviewAndLeavesTheEditedPropertyIntact() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad)
        let device = XCUIDevice.shared
        let previous = device.orientation
        defer { device.orientation = previous }
        device.orientation = .landscapeLeft
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        editor.typeText("Trip notes")
        tap("note.done")
        tap("note.properties")
        let close = app.buttons["inspector.close"].firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 5))
        let panel = app.navigationBars["Properties"].firstMatch
        XCTAssertTrue(panel.waitForExistence(timeout: 5))
        let frame = panel.frame
        XCTAssertGreaterThan(frame.minX, 300)
        capture("Inspector overview")
        tap("inspector.add")
        let name = app.textFields["inspector.key"].firstMatch
        XCTAssertTrue(name.waitForExistence(timeout: 5))
        name.tap()
        name.typeText("region")
        drag(from: frame.minX + 16)
        capture("Property draft after drag")
        XCTAssertTrue(name.isHittable)
        XCTAssertEqual(name.value as? String, "region")
        tap("Cancel")
        XCTAssertTrue(close.waitForExistence(timeout: 5))
        drag(from: frame.minX + frame.width * 0.1)
        XCTAssertTrue(close.waitForNonExistence(timeout: 4))
        capture("After dragging the overview")
        XCTAssertTrue((editor.value as? String)?.contains("Trip notes") == true)
    }

    private func tap(_ id: String) {
        let control = app.buttons[id].firstMatch
        XCTAssertTrue(control.waitForExistence(timeout: 10), id)
        control.tap()
    }

    private func drag(from position: CGFloat) {
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: position / app.frame.width, dy: 0.37))
        let end = start.withOffset(CGVector(dx: 225, dy: 0))
        start.press(forDuration: 0.05, thenDragTo: end, withVelocity: 350, thenHoldForDuration: 0)
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
