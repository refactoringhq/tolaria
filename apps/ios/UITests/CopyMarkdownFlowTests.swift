import XCTest

@MainActor
final class CopyMarkdownFlowTests: XCTestCase {
    private let app = XCUIApplication()

    func testCopyMarkdownIncludesTheLiveDraftAndLeavesTheSelectionEditable() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        editor.typeText("Field guide\n\n**Dunes** and sand")
        tap("note.done")
        tap("note.more")
        app.tapEditorMenuItem("Open the raw editor")
        let done = app.buttons["note.done"].firstMatch
        if done.isHittable { done.tap() }
        let original = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(original.contains("**Dunes**"))
        tap("note.more")
        app.tapEditorMenuItem("Share")
        capture("Share a copy")
        app.tapEditorMenuItem("Copy Markdown")
        XCTAssertTrue(editor.wait(for: \.isHittable, toEqual: true, timeout: 5))
        XCTAssertEqual(editor.value as? String, original)
        editor.tap()
        editor.typeKey("a", modifierFlags: .command)
        editor.typeText("Replacement")
        XCTAssertEqual(editor.value as? String, "Replacement")
        editor.typeKey("a", modifierFlags: .command)
        editor.typeKey("v", modifierFlags: .command)
        let pasted = NSPredicate(format: "value == %@", original)
        let match = XCTNSPredicateExpectation(predicate: pasted, object: editor)
        XCTAssertEqual(XCTWaiter.wait(for: [match], timeout: 4), .completed)
        let result = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(result.utf8.elementsEqual(original.utf8))
        capture("Pasted the copied Markdown")
    }

    private func tap(_ id: String) {
        let button = app.buttons[id].firstMatch
        XCTAssertTrue(button.wait(for: \.isHittable, toEqual: true, timeout: 15), id)
        button.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}

@MainActor
extension XCUIApplication {
    /// Toolbar menus can expose both a zero-size command and a real button.
    func tapEditorMenuItem(_ title: String) {
        let items = buttons.matching(NSPredicate(format: "label == %@", title))
        XCTAssertTrue(items.firstMatch.waitForExistence(timeout: 5), title)
        for attempt in 0...2 {
            let candidates = items.allElementsBoundByIndex.filter { !$0.frame.isEmpty }
            if let visible = candidates.first(where: { $0.isHittable }) {
                visible.tap()
                return
            }
            guard attempt < 2 else { break }
            if let menu = menus.allElementsBoundByIndex.first(where: { !$0.frame.isEmpty }) {
                menu.swipeUp()
            } else if let item = candidates.last, item.wait(for: \.isHittable, toEqual: true, timeout: 1) {
                item.tap()
                return
            }
        }
        XCTFail("No visible menu item for " + title)
    }
}
