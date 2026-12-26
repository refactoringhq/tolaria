import XCTest

@MainActor
final class InspectorOrderTests: XCTestCase {
    let app = XCUIApplication()
    private var phone: Bool { UIDevice.current.userInterfaceIdiom == .phone }

    func testExistingRelationshipAndMissingFieldFollowDeviceOrder() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let type = "Trip " + String(UUID().uuidString.prefix(6))
        create("---\ntype: Type\nPriority: High\n---\n# " + type)
        if phone { app.navigationBars.buttons.firstMatch.tap() }
        create("---\ntype: " + type + "\nOwner: '[[Trail crew]]'\n---\n# Field log")
        tap("note.properties")
        let close = app.buttons["inspector.close"].firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 5))
        if phone { expandSheet() }
        let linked = app.buttons["Trail crew"].firstMatch
        let missing = app.buttons["Priority"].firstMatch
        capture("Inspector field order")
        XCTAssertTrue(linked.waitForExistence(timeout: 4))
        XCTAssertTrue(missing.waitForExistence(timeout: 4))
        XCTAssertGreaterThan(linked.frame.height, 0)
        XCTAssertGreaterThan(missing.frame.height, 0)
        if phone {
            XCTAssertLessThan(linked.frame.maxY, missing.frame.minY)
        } else {
            XCTAssertLessThan(missing.frame.maxY, linked.frame.minY)
        }
        XCTAssertEqual(missing.value as? String, "Add property")
        missing.tap()
        let key = app.textFields["inspector.key"].firstMatch
        XCTAssertTrue(key.waitForExistence(timeout: 4))
        XCTAssertEqual(key.value as? String, "Priority")
        tap("Cancel")
        XCTAssertTrue(missing.waitForExistence(timeout: 4))
    }

    private func expandSheet() {
        let bar = app.navigationBars["Properties"].firstMatch
        XCTAssertTrue(bar.waitForExistence(timeout: 4))
        let top = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.12))
        let middle = CGVector(dx: 0.5, dy: 0.5)
        let threshold = app.frame.height * 0.3
        for _ in 0..<2 where bar.frame.midY > threshold {
            let start = bar.coordinate(withNormalizedOffset: middle)
            start.press(forDuration: 0.1, thenDragTo: top, withVelocity: 600, thenHoldForDuration: 0.2)
        }
        XCTAssertLessThan(bar.frame.midY, threshold)
    }

    private func create(_ source: String) {
        tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        editor.typeText("New")
        tap("note.done")
        mode("Open the raw editor")
        let template = editor.value as? String ?? ""
        XCTAssertTrue(template.hasPrefix("---"))
        // Stay inside the text inset, beyond the iPad column divider.
        editor.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 19, dy: 15)).tap()
        XCTAssertTrue(app.buttons["note.done"].firstMatch.waitForExistence(timeout: 5))
        editor.typeText(source + "\n\n")
        tap("note.done")
        XCTAssertEqual(editor.value as? String, source + "\n\n" + template)
        mode("Return to the editor")
    }

    private func mode(_ label: String) {
        let control = app.buttons[label].firstMatch
        if !control.exists || !control.isHittable { tap("note.more") }
        tap(label)
    }

    private func tap(_ id: String) {
        let controls = app.buttons.matching(NSPredicate(format: "identifier == %@ OR label == %@", id, id))
        XCTAssertTrue(controls.firstMatch.waitForExistence(timeout: 10), id)
        guard let visible = controls.allElementsBoundByIndex.first(where: { $0.isHittable }) else {
            return XCTFail("No visible button for \(id)")
        }
        visible.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
