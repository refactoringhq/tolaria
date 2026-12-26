import XCTest

@MainActor
final class QuickOpenFileTests: XCTestCase {
    let app = XCUIApplication()
    private let filename = "1776368405939-CleanShot_2026-04-16_at_21.39.35_2x.png"

    func testOpenStarterAttachmentThenReturnToItFromRecents() throws {
        continueAfterFailure = false
        let device = XCUIDevice.shared
        let previous = device.orientation
        defer { device.orientation = previous }
        device.orientation = .portrait
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let field = openSearch()
        field.typeText("1776368405939")
        let result = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", filename)).firstMatch
        let found = result.waitForExistence(timeout: 5)
        capture("Search the starter vault for an image")
        XCTAssertTrue(found)
        field.typeText("\n")
        let actions = app.buttons["file.actions"].firstMatch
        XCTAssertTrue(actions.waitForExistence(timeout: 6))
        capture("Open attachment")
        app.buttons["Done"].firstMatch.tap()
        _ = openSearch()
        XCTAssertTrue(result.waitForExistence(timeout: 4))
        capture("Recent file")
        result.tap()
        XCTAssertTrue(actions.waitForExistence(timeout: 6))
    }

    private func openSearch() -> XCUIElement {
        let search = app.buttons["library.search"].firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 14))
        search.tap()
        let field = app.searchFields["Search notes"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        field.tap()
        return field
    }

    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
