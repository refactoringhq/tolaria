import XCTest

@MainActor
final class HeadingLinkFlowTests: XCTestCase {
    private let app = XCUIApplication()
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_WELCOME_TOUR"] = "0"
    }

    func testOpeningASameNoteWikiHeadingPreservesTheCurrentDocument() throws {
        app.launch()
        tap("library.compose")
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        let rows = String(repeating: "A\n", count: 40)
        editor.typeText("[[#Harbor|Jump to Harbor]]\n\n" + rows + "## Harbor\n" + rows)
        tap("note.done")
        let original = try XCTUnwrap(editor.value as? String)
        tap("note.jump")
        tap("note.jump.row.-1")
        let first = editor.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 116, dy: 34))
        first.press(forDuration: 1)
        tap("Open")
        assertHeadingVisible("Harbor")
        XCTAssertEqual(editor.value as? String, original)
        XCTAssertFalse(app.buttons["note.done"].firstMatch.exists)
    }

    // Same disposable Getting Started fixture as VaultLinkTests.
    func testColdAppLinkOpensASectionInTheStarterGuide() throws {
        if app.state != .notRunning { app.terminate() }
        let url = "tolaria://getting-started/tolaria-editor.md#Breadcrumb%20Bar%20Actions"
        app.open(try XCTUnwrap(URL(string: url)))
        XCTAssertTrue(editor.waitForExistence(timeout: 20))
        assertHeadingVisible("Breadcrumb Bar Actions")
    }

    private func assertHeadingVisible(_ title: String) {
        let predicate = NSPredicate(format: "identifier BEGINSWITH 'note.section.' AND label == %@", title)
        let button = app.buttons.matching(predicate).firstMatch
        XCTAssertTrue(button.wait(for: \.isHittable, toEqual: true, timeout: 7))
        let capture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        capture.name = title
        capture.lifetime = .keepAlways
        add(capture)
    }

    private func tap(_ id: String) {
        let button = app.buttons[id].firstMatch
        XCTAssertTrue(button.wait(for: \.isHittable, toEqual: true, timeout: 15), id)
        button.tap()
    }
}
