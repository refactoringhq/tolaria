import XCTest

@MainActor
final class ConfirmedDeletionTests: XCTestCase {
    let app = XCUIApplication()
    private let remove = "Permanently delete selected notes"

    func testCancelKeepsBothNotesAndUndoRestoresTheConfirmedPair() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let first = create("Harbor")
        let second = create("Grove")
        XCTAssertTrue(first.waitForExistence(timeout: 10))
        XCTAssertTrue(second.waitForExistence(timeout: 10))
        first.selectFromPreview(in: app)
        XCTAssertTrue(app.buttons[remove].firstMatch.waitForExistence(timeout: 5))
        second.tap()
        let count = app.staticTexts["2 selected"].firstMatch
        capture("Selected notes")
        XCTAssertTrue(count.waitForExistence(timeout: 6))
        let trash = app.buttons[remove].firstMatch.frame
        tap(remove)
        capture("Confirm the original pair")
        checkDeleteAnchor(in: app, title: remove, source: trash)
        if UIDevice.current.userInterfaceIdiom == .pad {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.2)).tap()
        } else {
            tap("Cancel")
        }
        XCTAssertTrue(count.waitForExistence(timeout: 4))
        XCTAssertTrue(first.exists && second.exists)
        tap(remove)
        tap(remove)
        let undo = app.buttons["workspace.undo"].firstMatch
        XCTAssertTrue(undo.waitForExistence(timeout: 6))
        capture("Undo the pair")
        XCTAssertFalse(first.exists || second.exists)
        undo.tap()
        XCTAssertTrue(first.waitForExistence(timeout: 7))
        XCTAssertTrue(second.waitForExistence(timeout: 7))
        capture("Both notes restored")
    }

    func testRotatingASingleSelectionKeepsTheTrashButtonAsPresenter() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad)
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_BULK_FIXTURE"] != nil)
        continueAfterFailure = false
        let device = XCUIDevice.shared
        let previous = device.orientation
        defer { device.orientation = previous }
        device.orientation = .portrait
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let field = app.buttons["note.Field.md"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 20))
        field.selectFromPreview(in: app)
        let trash = app.buttons[remove].firstMatch
        XCTAssertTrue(trash.waitForExistence(timeout: 5))
        let count = app.staticTexts["1 selected"].firstMatch
        XCTAssertTrue(count.waitForExistence(timeout: 4))
        capture("One selected before rotation")
        device.orientation = .landscapeLeft
        let landscape = NSPredicate { object, _ in
            guard let window = object as? XCUIApplication else { return false }
            return window.frame.width > window.frame.height
        }
        let ready = XCTNSPredicateExpectation(predicate: landscape, object: app)
        XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 5), .completed)
        XCTAssertTrue(count.exists && trash.isHittable)
        let origin = trash.frame
        trash.tap()
        capture("Landscape single selection confirmation")
        checkDeleteAnchor(in: app, title: remove, source: origin)
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.2)).tap()
        XCTAssertTrue(count.waitForExistence(timeout: 4))
        app.buttons["Done"].firstMatch.tap()
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["workspace.undo"].firstMatch.exists)
        capture("Field after cancelling in landscape")
    }

    private func create(_ prefix: String) -> XCUIElement {
        let search = app.buttons["library.search"].firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 20))
        XCTAssertTrue(search.wait(for: \.isHittable, toEqual: true, timeout: 5))
        tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        let title = prefix + " " + UUID().uuidString.prefix(6)
        editor.typeText(title)
        tap("note.done")
        let filename = app.buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(filename.waitForExistence(timeout: 5))
        let file = filename.label
        app.terminate()
        app.launch()
        let note = app.buttons["note." + file].firstMatch
        XCTAssertTrue(note.waitForExistence(timeout: 15))
        XCTAssertTrue(note.label.contains(title))
        // In selection mode the list owns the tap and the button becomes a cell.
        let match = NSPredicate(format: "label CONTAINS %@", title)
        return app.collectionViews.descendants(matching: .any).matching(match).firstMatch
    }

    private func tap(_ id: String) {
        let buttons = app.buttons.matching(NSPredicate(format: "identifier == %@ OR label == %@", id, id))
        XCTAssertTrue(buttons.firstMatch.waitForExistence(timeout: 15), id)
        guard let visible = buttons.allElementsBoundByIndex.last(where: { $0.isHittable }) else {
            return XCTFail("No visible button for \(id)")
        }
        visible.tap()
    }

    private func capture(_ title: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = title
        image.lifetime = .keepAlways
        add(image)
    }
}

/// A regular-width system confirmation should point back to its source.
/// The phone and narrow windows use a system action sheet instead.
@MainActor
func checkDeleteAnchor(in app: XCUIApplication, title: String, source: CGRect) {
    guard app.frame.width >= 700 else { return }
    let buttons = app.buttons.matching(NSPredicate(format: "label == %@", title))
    guard let action = buttons.allElementsBoundByIndex.last(where: { $0.isHittable }) else {
        return XCTFail("Missing confirmation action")
    }
    let frame = action.frame
    let origin = CGPoint(x: source.midX, y: source.midY)
    let detail = "Source \(source) confirmation \(frame)"
    XCTContext.runActivity(named: detail) { _ in
        XCTAssertTrue(frame.insetBy(dx: -26, dy: -124).contains(origin), detail)
        XCTAssertFalse(frame.intersects(source), detail)
    }
}
