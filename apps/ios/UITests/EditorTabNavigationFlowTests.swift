import XCTest

@MainActor
final class EditorTabNavigationFlowTests: XCTestCase {
    private let app = XCUIApplication()
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
    }

    func testListTabAndShiftTabKeepCaretAndUndoOneEdit() throws {
        editor.typeText("Trip\n- [ ] Pack")
        let original = try XCTUnwrap(editor.value as? String)
        let nested = original.replacingOccurrences(of: "- [ ] Pack", with: "  - [ ] Pack")
        XCTAssertNotEqual(original, nested)
        editor.typeKey(.tab, modifierFlags: [])
        expect(nested, in: editor)
        capture("Indented task")
        editor.typeKey(.tab, modifierFlags: .shift)
        expect(original, in: editor)
        editor.typeKey("z", modifierFlags: .command)
        expect(nested, in: editor)
        editor.typeText(" bags")
        expect(nested.replacingOccurrences(of: "Pack", with: "Pack bags"), in: editor)
    }

    func testTableTabAndShiftTabCrossRowsAndCancelPreservesSource() throws {
        editor.typeText("Trip\n\n| Place | Time |\n| --- | --- |\n|   |   |\n\nEnd")
        tap("note.done")
        let original = try XCTUnwrap(editor.value as? String)
        tap("note.more")
        tap("note.table.edit")
        let first = cell("0.0")
        XCTAssertTrue(first.wait(for: \.isHittable, toEqual: true, timeout: 6))
        first.tap()
        first.typeKey(.tab, modifierFlags: [])
        app.typeKey("a", modifierFlags: .command)
        app.typeText("Hour")
        expect("Hour", in: cell("0.1"))
        app.typeKey(.tab, modifierFlags: [])
        app.typeText("Roma")
        expect("Roma", in: cell("1.0"))
        capture("Tab crossed from header to first row")
        app.typeKey(.tab, modifierFlags: .shift)
        app.typeKey("a", modifierFlags: .command)
        app.typeText("When")
        expect("When", in: cell("0.1"))
        expect("Place", in: first)
        expect("Roma", in: cell("1.0"))
        tap("Cancel")
        expect(original, in: editor)
    }

    private func tap(_ id: String) {
        let control = app.buttons[id].firstMatch
        XCTAssertTrue(control.wait(for: \.isHittable, toEqual: true, timeout: 12), id)
        control.tap()
    }

    private func cell(_ id: String) -> XCUIElement {
        app.descendants(matching: .any)["note.table." + id].firstMatch
    }

    private func expect(_ value: String, in field: XCUIElement) {
        let changed = XCTNSPredicateExpectation(predicate: NSPredicate(format: "value == %@", value), object: field)
        XCTAssertEqual(XCTWaiter.wait(for: [changed], timeout: 4), .completed, field.value as? String ?? "")
    }

    private func capture(_ name: String) {
        let evidence = XCTAttachment(screenshot: app.screenshot())
        evidence.name = name
        evidence.lifetime = .keepAlways
        add(evidence)
    }
}
