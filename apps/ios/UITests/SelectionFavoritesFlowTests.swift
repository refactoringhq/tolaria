import XCTest

@MainActor
final class SelectionFavoritesFlowTests: XCTestCase {
    private let app = XCUIApplication()

    /// The disposable studio Inbox has a mixture of starred and unstarred notes.
    func testSelectAllClearAndStarAsOneChange() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_WELCOME_TOUR"] = "0"
        app.launch()
        edit()
        tap("selection.all")
        XCTAssertEqual(button("selection.favorite").label, "Favorite")
        XCTAssertTrue(button("selection.favorite").isEnabled)
        tap("selection.all")
        XCTAssertFalse(button("selection.favorite").isEnabled)
        tap("selection.all")
        let capture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        capture.name = "All visible notes selected"
        capture.lifetime = .keepAlways
        add(capture)
        tap("selection.favorite")
        edit()
        tap("selection.all")
        XCTAssertEqual(button("selection.favorite").label, "Unfavorite")
        tap("Done")
        tap("library.more")
        tap("Undo")
    }

    private func edit() {
        tap("library.more")
        tap("library.edit")
    }

    private func button(_ id: String) -> XCUIElement {
        app.buttons[id].firstMatch
    }

    private func tap(_ id: String) {
        let control = button(id)
        XCTAssertTrue(control.wait(for: \.isHittable, toEqual: true, timeout: 12), id)
        control.tap()
    }
}
