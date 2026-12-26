import XCTest

@MainActor
final class FindModeTests: XCTestCase {
    let app = XCUIApplication()

    func testSwitchingFromSourceRechecksHiddenMatchesEvenWhenTheTextIsIdentical() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        editor.typeText("Link check")
        tap("note.done")
        switchMode("Open the raw editor")
        let template = editor.value as? String ?? ""
        XCTAssertTrue(template.hasPrefix("---"))
        // Stay inside the text inset, beyond the iPad column divider.
        editor.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 19, dy: 15)).tap()
        XCTAssertTrue(app.buttons["note.done"].firstMatch.waitForExistence(timeout: 5))
        let heading = "# Journal " + String(UUID().uuidString.prefix(6))
        let intro = heading + "\n[Read](https://site.test)\n![](https://site.test/a.png)\n\n"
        editor.typeText(intro)
        tap("note.done")
        let content = intro + template
        XCTAssertEqual(editor.value as? String, content)
        tap("note.more")
        tap("Replace in Note")
        let query = app.textFields["note.find.query"].firstMatch
        XCTAssertTrue(query.waitForExistence(timeout: 6))
        query.tap()
        query.typeText("site.test")
        let all = app.buttons["All"].firstMatch
        XCTAssertTrue(all.waitForExistence(timeout: 4))
        XCTAssertTrue(all.isEnabled)
        let count = app.staticTexts["1 / 2"].firstMatch
        XCTAssertTrue(count.waitForExistence(timeout: 4))
        capture("Source destination")
        switchMode("Return to the editor")
        XCTAssertEqual(editor.value as? String, content)
        XCTAssertEqual(query.value as? String, "site.test")
        capture("Hidden destination")
        XCTAssertTrue(app.staticTexts["No matches"].firstMatch.waitForExistence(timeout: 4))
        XCTAssertFalse(count.exists)
        XCTAssertFalse(all.isEnabled)
        switchMode("Open the raw editor")
        XCTAssertTrue(count.waitForExistence(timeout: 4))
        XCTAssertTrue(all.isEnabled)
        XCTAssertEqual(editor.value as? String, content)
    }

    private func switchMode(_ label: String) {
        let control = app.buttons[label].firstMatch
        if !control.exists || !control.isHittable { tap("note.more") }
        tap(label)
    }

    private func tap(_ key: String) {
        let matches = app.buttons.matching(NSPredicate(format: "identifier == %@ OR label == %@", key, key))
        XCTAssertTrue(matches.firstMatch.waitForExistence(timeout: 10), key)
        guard let visible = matches.allElementsBoundByIndex.first(where: { $0.isHittable }) else {
            return XCTFail("No visible button for \(key)")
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
