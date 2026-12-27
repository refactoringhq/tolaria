import XCTest

@MainActor
final class InspectorShortcutsTests: XCTestCase {
    let app = XCUIApplication()
    private var phone: Bool { UIDevice.current.userInterfaceIdiom == .phone }
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var key: XCUIElement { app.textFields["inspector.key"].firstMatch }

    func testMissingPropertyShortcutsCancelAndPersistTheChosenField() throws {
        launch()
        let title = "Route " + UUID().uuidString.prefix(6)
        create(String(title))
        inspector()
        capture("Suggested properties and links")
        tap("inspector.suggest.status")
        if !key.waitForExistence(timeout: 1) { tap("inspector.customStatus") }
        XCTAssertTrue(key.waitForExistence(timeout: 5))
        XCTAssertEqual(key.value as? String, "status")
        tap("Cancel")
        tap("inspector.suggest.url")
        XCTAssertTrue(key.waitForExistence(timeout: 5))
        XCTAssertEqual(key.value as? String, "url")
        let field = app.descendants(matching: .any)["inspector.value"].firstMatch
        field.tap()
        let address = "https://example.invalid/map"
        field.typeText(address)
        tap("inspector.save")
        let edit = app.buttons["inspector.edit.url"].firstMatch
        XCTAssertTrue(edit.waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["inspector.suggest.url"].firstMatch.exists)
        capture("URL in Properties")
        tap("inspector.close")
        tap("note.more")
        tap("File")
        tap("Save Note")
        app.terminate()
        app.launch()
        let row = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 15))
        row.tap()
        inspector()
        tap("inspector.edit.url")
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        XCTAssertEqual(field.value as? String, address)
        capture("Reopened URL")
    }

    func testRelationshipShortcutOpensTheLinkedNotesNeighborhood() throws {
        launch()
        let tag = String(UUID().uuidString.prefix(6))
        let target = "Cove " + tag
        let source = "Map " + tag
        create(target)
        if phone { app.navigationBars.buttons.firstMatch.tap() }
        create(source)
        inspector()
        tap("inspector.suggest.related_to")
        let name = app.textFields["inspector.relationship.key"].firstMatch
        XCTAssertTrue(name.waitForExistence(timeout: 5))
        XCTAssertEqual(name.value as? String, "related_to")
        let search = app.textFields["inspector.relationship.target"].firstMatch
        search.tap()
        search.typeText(target)
        try visibleTarget(target).tap()
        let close = app.buttons["inspector.close"].firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 5))
        capture("Linked target")
        try visibleTarget(target).press(forDuration: 0.9)
        capture("Relationship menu")
        tap("Open note's neighborhood")
        XCTAssertTrue(app.navigationBars[target].firstMatch.waitForExistence(timeout: 8))
        let closed = close.waitForNonExistence(timeout: 4)
        capture("Target neighborhood")
        if !closed {
            // Portrait iPad can keep the dismissed inspector in the view tree beyond the trailing edge.
            XCTAssertFalse(close.isHittable)
            XCTAssertFalse(app.frame.intersects(close.frame))
        }
        if !phone {
            waitForNote(target)
            let back = app.buttons["Go Back"].firstMatch
            if !back.exists || !back.isHittable {
                tap("note.more")
                tap("Navigation")
            }
            tap("Go Back")
            waitForNote(source)
            capture("Back to source")
        }
    }

    // History navigation can finish reading the note after the tap animation ends.
    private func waitForNote(_ title: String) {
        let heading = NSPredicate(format: "value CONTAINS %@", "# " + title)
        let shown = XCTNSPredicateExpectation(predicate: heading, object: editor)
        XCTAssertEqual(XCTWaiter.wait(for: [shown], timeout: 8), .completed)
    }

    private func visibleTarget(_ title: String) throws -> XCUIElement {
        let condition = NSPredicate(format: "label CONTAINS %@ AND NOT (identifier BEGINSWITH 'note.')", title)
        let candidates = app.buttons.matching(condition)
        XCTAssertTrue(candidates.firstMatch.waitForExistence(timeout: 5))
        return try XCTUnwrap(candidates.allElementsBoundByIndex.first(where: { $0.isHittable }))
    }

    private func create(_ title: String) {
        tap("library.compose")
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        editor.typeText(title)
        tap("note.done")
    }

    private func launch() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
    }

    private func inspector() {
        tap("note.properties")
        let bar = app.navigationBars["Properties"].firstMatch
        XCTAssertTrue(bar.waitForExistence(timeout: 5))
        guard phone else { return }
        let top = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.12))
        let middle = CGVector(dx: 0.5, dy: 0.5)
        for _ in 0..<2 where bar.frame.midY > app.frame.height * 0.3 {
            bar.coordinate(withNormalizedOffset: middle)
                .press(forDuration: 0.1, thenDragTo: top, withVelocity: 600, thenHoldForDuration: 0.2)
        }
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
