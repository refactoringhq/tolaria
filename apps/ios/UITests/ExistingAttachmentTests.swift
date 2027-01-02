import XCTest

@MainActor
final class ExistingAttachmentTests: XCTestCase {
    let app = XCUIApplication()

    func testInsertAStarterPictureAfterTitleAutosaveKeepsTheOriginalReference() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        let title = "Photo" + UUID().uuidString.prefix(6).lowercased()
        editor.typeText(title + "\n[[" + title)
        // The freshly created title appears only after the new catalog arrives.
        tap("note.suggestion.[[." + title)
        editor.typeText("\n")
        if UIDevice.current.userInterfaceIdiom == .pad { tap("Text formatting") }
        tap("Insert")
        tap("Insert attachment")
        let asset = "1776368405939-CleanShot_2026-04-16_at_21.39.35_2x.png"
        let option = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", asset)).firstMatch
        let available = option.waitForExistence(timeout: 6)
        capture("Existing attachments after title save")
        XCTAssertTrue(available)
        option.tap()
        let picture = app.buttons["note.picture.0"].firstMatch
        XCTAssertTrue(picture.waitForExistence(timeout: 8))
        let text = try XCTUnwrap(editor.value as? String)
        let path = "attachments/" + asset
        XCTAssertEqual(text.components(separatedBy: path).count, 2)
        XCTAssertTrue(text.contains("](" + path + ")"))
        capture("Inserted existing attachment")
    }

    private func tap(_ key: String) {
        let options = app.buttons.matching(NSPredicate(format: "identifier == %@ OR label == %@", key, key))
        XCTAssertTrue(options.firstMatch.waitForExistence(timeout: 20), key)
        guard let item = options.allElementsBoundByIndex.first(where: { $0.isHittable }) else {
            return XCTFail("No visible button for \(key)")
        }
        item.tap()
    }

    private func capture(_ name: String) {
        let snapshot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        snapshot.name = name
        snapshot.lifetime = .keepAlways
        add(snapshot)
    }
}
