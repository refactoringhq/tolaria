import XCTest

@MainActor
final class InspectorOrderTests: XCTestCase {
    let app = XCUIApplication()
    private var phone: Bool { UIDevice.current.userInterfaceIdiom == .phone }

    func testDefaultRowsAreEditableWithoutMaterializingMetadataOnCancel() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_WELCOME_TOUR"] = "0"
        app.launch()
        create("---\ntype: Note\n---\n# Default rows")
        openInspector()
        let fields = ["title", "date", "url", "tags"].map { app.buttons["inspector.suggest." + $0].firstMatch }
        var previous = app.buttons["inspector.filename"].firstMatch
        for field in fields {
            XCTAssertTrue(field.waitForExistence(timeout: 4))
            XCTAssertEqual(field.value as? String, "Empty")
            XCTAssertLessThan(previous.frame.midY, field.frame.midY)
            previous = field
        }
        capture("Default properties and links")
        tap("inspector.suggest.tags")
        let key = app.textFields["inspector.key"].firstMatch
        XCTAssertTrue(key.waitForExistence(timeout: 4))
        XCTAssertEqual(key.value as? String, "tags")
        XCTAssertFalse(app.buttons["inspector.save"].firstMatch.isEnabled)
        tap("Cancel")
        XCTAssertTrue(previous.waitForExistence(timeout: 4))
        XCTAssertFalse(app.buttons["inspector.edit.tags"].firstMatch.exists)
    }

    func testExistingRelationshipFollowsMissingTypeFieldsOnBothDevices() {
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
        XCTAssertLessThan(missing.frame.maxY, linked.frame.minY)
        XCTAssertEqual(missing.value as? String, "Empty")
        missing.tap()
        let key = app.textFields["inspector.key"].firstMatch
        XCTAssertTrue(key.waitForExistence(timeout: 4))
        XCTAssertEqual(key.value as? String, "Priority")
        tap("Cancel")
        XCTAssertTrue(missing.waitForExistence(timeout: 4))
    }

    func testRelationshipTargetsRemoveOnlyTheChosenLink() throws {
        let title = startLinks()
        let unresolved = app.buttons["Lookout"].firstMatch
        let unlink = unlinkControl(for: "Lookout")
        let linked = editorGuide
        capture("Relationship controls")
        checkTargets(open: unresolved, unlink: unlink)
        checkTargets(open: linked, unlink: unlinkControl(for: "Editor guide"))
        unlink.coordinate(withNormalizedOffset: CGVector(dx: 0.15, dy: 0.15)).tap()
        XCTAssertTrue(unlink.waitForNonExistence(timeout: 6))
        XCTAssertTrue(linked.waitForExistence(timeout: 5))
        capture("Only the chosen link was removed")
        app.terminate()
        app.launch()
        let note = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(note.waitForExistence(timeout: 15))
        note.tap()
        openInspector()
        XCTAssertTrue(linked.waitForExistence(timeout: 5))
        XCTAssertFalse(unlink.exists)
        capture("Remaining link after restart")
        linked.coordinate(withNormalizedOffset: CGVector(dx: 0.84, dy: 0.15)).tap()
        let name = app.buttons["editor-filename-action"].firstMatch
        let destination = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label == 'tolaria-editor.md'"),
                                                    object: name)
        XCTAssertEqual(XCTWaiter.wait(for: [destination], timeout: 7), .completed)
    }

    func testLinkedPickerChoiceIsSelectedAndUnavailable() {
        _ = startLinks()
        tap("inspector.relationship.add.related_to")
        let search = app.textFields["inspector.relationship.target"].firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 6))
        search.tap()
        search.typeText("Editor")
        let linked = editorGuide
        XCTAssertTrue(linked.waitForExistence(timeout: 5))
        capture("Already linked in the picker")
        XCTAssertFalse(linked.isEnabled)
        XCTAssertTrue(linked.isSelected)
        let other = app.buttons.matching(NSPredicate(format: "label CONTAINS 'editor-playground.md'")).firstMatch
        XCTAssertTrue(other.waitForExistence(timeout: 5))
        XCTAssertTrue(other.isEnabled)
        XCTAssertFalse(other.isSelected)
    }

    private var editorGuide: XCUIElement {
        let match = NSPredicate(format: "label CONTAINS 'tolaria-editor.md' AND NOT (identifier BEGINSWITH 'note.')")
        return app.buttons.matching(match).firstMatch
    }

    private func unlinkControl(for name: String) -> XCUIElement {
        let match = NSPredicate(format: "identifier == 'inspector.relationship.unlink' AND value == %@", name)
        return app.buttons.matching(match).firstMatch
    }

    private func checkTargets(open: XCUIElement, unlink: XCUIElement) {
        XCTAssertTrue(unlink.waitForExistence(timeout: 4))
        XCTAssertTrue(open.waitForExistence(timeout: 4))
        let link = open.frame
        let control = unlink.frame
        XCTAssertGreaterThanOrEqual(control.width, 43.99)
        XCTAssertGreaterThanOrEqual(control.height, 43.99)
        XCTAssertGreaterThanOrEqual(link.height, 43.99)
        XCTAssertFalse(link.intersects(control))
        XCTAssertLessThanOrEqual(control.minX - link.maxX, 12)
    }

    private func startLinks() -> String {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let title = "Route " + UUID().uuidString.prefix(6)
        create("---\nrelated_to: ['[[Lookout]]', '[[tolaria-editor|Editor guide]]']\n---\n# " + title)
        openInspector()
        return String(title)
    }

    private func openInspector() {
        tap("note.properties")
        XCTAssertTrue(app.buttons["inspector.close"].firstMatch.waitForExistence(timeout: 5))
        if phone { expandSheet() }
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
