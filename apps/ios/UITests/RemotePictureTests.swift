import XCTest

@MainActor
final class RemotePictureTests: XCTestCase {
    let app = XCUIApplication()

    func testRemoteWikiPictureRequiresExplicitDownloadAndPreservesSource() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        let title = "Illustration " + String(UUID().uuidString.prefix(6))
        let markup = "![[https://img.invalid/cover.png|Cover]]"
        editor.typeText(title + "\n" + markup)
        tap("note.done")
        let before = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(before.contains(markup))
        XCTAssertFalse(app.buttons["note.picture.0"].firstMatch.exists)
        tap("note.more")
        tap("note.reader.toggle")
        let fetch = app.buttons["note.reader.fetchImage"].firstMatch
        let available = fetch.waitForExistence(timeout: 5)
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = "Wiki image before downloading"
        shot.lifetime = .keepAlways
        add(shot)
        XCTAssertTrue(available)
        XCTAssertTrue(fetch.isHittable)
        XCTAssertTrue(fetch.label.contains("img.invalid"))
        tap("note.more")
        tap("note.reader.toggle")
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        XCTAssertEqual(editor.value as? String, before)
    }

    private func tap(_ id: String) {
        let control = app.buttons[id].firstMatch
        XCTAssertTrue(control.waitForExistence(timeout: 14), id)
        control.tap()
    }
}
