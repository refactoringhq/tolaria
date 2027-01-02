import XCTest

@MainActor
final class EditorPreviewTests: XCTestCase {
    private let app = XCUIApplication()

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_WELCOME_TOUR"] = "0"
        app.launch()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 20))
        app.showVaultSidebar()
    }

    func testUnsavedFilterUpdatesResultsAndCanBeCancelled() {
        tap("sidebar.create")
        tap("createMenu.view")
        tap("view.filters")
        XCTAssertTrue(element("view.preview.count").waitForExistence(timeout: 6))
        capture("Open notes before filtering")
        tap("view.addFilter")
        let value = element("view.value")
        XCTAssertTrue(value.waitForExistence(timeout: 5))
        value.tap()
        value.typeText("MissingType" + UUID().uuidString.prefix(6))
        let list = app.collectionViews.containing(.button, identifier: "view.addFilter").firstMatch
        reveal(element("view.preview.empty"), in: list)
        XCTAssertFalse(element("view.preview.count").exists)
        capture("No matching notes")
        let back = app.navigationBars.buttons["Create View"].firstMatch
        XCTAssertTrue(back.waitForExistence(timeout: 4))
        back.tap()
        XCTAssertTrue(element("view.preview.empty").waitForExistence(timeout: 6))
        tap("Cancel")
        XCTAssertTrue(app.buttons["sidebar.create"].firstMatch.waitForExistence(timeout: 5))
    }

    func testTypePreviewReflectsUnsavedSidebarLabel() {
        let sidebar = app.collectionViews.containing(.button, identifier: "sidebar.Inbox").firstMatch
        let type = app.buttons["sidebar.Note"].firstMatch
        reveal(type, in: sidebar)
        type.press(forDuration: 0.8)
        tap("type.edit.Note")
        let name = app.textFields["type.label"].firstMatch
        XCTAssertTrue(name.waitForExistence(timeout: 6))
        name.tap()
        name.typeKey("a", modifierFlags: .command)
        name.typeText("Field journals")
        let list = app.collectionViews.containing(.textField, identifier: "type.label").firstMatch
        let title = element("type.preview.label")
        reveal(title, in: list)
        XCTAssertEqual(title.label, "Field journals")
        capture("Type preview before saving")
        tap("Cancel")
        XCTAssertTrue(type.waitForExistence(timeout: 6))
        XCTAssertFalse(type.label.contains("Field journals"))
    }

    private func reveal(_ row: XCUIElement, in list: XCUIElement) {
        for _ in 0..<4 {
            if row.wait(for: \.isHittable, toEqual: true, timeout: 1) { return }
            list.swipeUp(velocity: 850)
        }
        XCTAssertTrue(row.wait(for: \.isHittable, toEqual: true, timeout: 3))
    }

    private func element(_ id: String) -> XCUIElement {
        app.descendants(matching: .any)[id].firstMatch
    }

    private func tap(_ id: String) {
        let button = app.buttons[id].firstMatch
        XCTAssertTrue(button.wait(for: \.isHittable, toEqual: true, timeout: 8), id)
        button.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
