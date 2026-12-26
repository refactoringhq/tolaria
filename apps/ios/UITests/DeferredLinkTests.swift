import XCTest

@MainActor
final class DeferredLinkTests: XCTestCase {
    let app = XCUIApplication()
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private let marker = String(UUID().uuidString.prefix(6))

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
    }

    func testTableDraftSavesBeforeFollowingIncomingLink() throws {
        editor.typeText("Trip \(marker)\n| Name | Qty |\n| :--- | ---: |\n|  | 2 |")
        tap("note.done")
        tap("note.more")
        tap("note.table.edit")
        let cell = app.descendants(matching: .any)["note.table.1.0"].firstMatch
        XCTAssertTrue(cell.waitForExistence(timeout: 5))
        cell.tap()
        cell.typeText("Lantern")
        try receiveLink(whileEditing: "note.block.save")
        cell.typeText("s")
        XCTAssertEqual(cell.value as? String, "Lanterns")
        tap("note.block.save")
        try checkReopenedNote { source in
            XCTAssertTrue(source.contains("Lanterns"))
            XCTAssertTrue(source.contains("Qty"))
        }
    }

    func testLinkDraftCanBeCancelledBeforeFollowingIncomingLink() throws {
        editor.typeText("[Explore the editor \(marker)](tolaria-editor.md)")
        let original = try XCTUnwrap(editor.value as? String)
        tap("note.done")
        let point = editor.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 116, dy: 34))
        point.press(forDuration: 1)
        tap("Edit link")
        let label = app.textFields["note.link.label"].firstMatch
        XCTAssertTrue(label.waitForExistence(timeout: 5))
        label.tap()
        label.typeText("draft")
        try receiveLink(whileEditing: "note.link.save")
        XCTAssertTrue((label.value as? String)?.contains("draft") == true)
        tap("Cancel")
        try checkReopenedNote { source in XCTAssertEqual(source, original) }
    }

    private func receiveLink(whileEditing id: String) throws {
        let save = app.buttons[id].firstMatch
        XCTAssertTrue(save.waitForExistence(timeout: 5))
        XCTAssertTrue(save.isEnabled)
        capture("Draft before incoming link")
        let url = try XCTUnwrap(URL(string: "tolaria://getting-started/tolaria-editor.md"))
        XCUIDevice.shared.system.open(url)
        let lost = save.waitForNonExistence(timeout: 2)
        capture("While the incoming link waits")
        XCTAssertFalse(lost)
        XCTAssertTrue(save.isHittable && save.isEnabled)
    }

    private func checkReopenedNote(_ check: (String) -> Void) throws {
        let guide = NSPredicate(format: "value CONTAINS %@", "# Editor")
        let shown = XCTNSPredicateExpectation(predicate: guide, object: editor)
        XCTAssertEqual(XCTWaiter.wait(for: [shown], timeout: 8), .completed)
        capture("Destination after closing form")
        app.terminate()
        app.launch()
        let row = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", marker)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 15))
        row.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        capture("Original note after relaunch")
        check(try XCTUnwrap(editor.value as? String))
    }

    private func tap(_ id: String) {
        let button = app.buttons[id].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 10), id)
        button.tap()
    }

    private func capture(_ title: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = title
        image.lifetime = .keepAlways
        add(image)
    }
}
