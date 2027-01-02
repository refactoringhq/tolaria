import XCTest

@MainActor
final class BrowseCreateTests: XCTestCase {
    private let app = XCUIApplication()

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_WELCOME_TOUR"] = "0"
        app.launch()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 20))
        app.showVaultSidebar()
    }

    func testBrowsePlusOpensAtTheButtonAndClosesInPlace() {
        let add = button("sidebar.create")
        let anchor = add.frame
        add.tap()
        let close = button("createMenu.close")
        XCTAssertEqual(close.frame.midX, anchor.midX, accuracy: 3)
        XCTAssertEqual(close.frame.midY, anchor.midY, accuracy: 3)
        let note = button("createMenu.note")
        let typed = button("createMenu.fromType")
        let type = button("createMenu.newType")
        let folder = button("createMenu.folder")
        let view = button("createMenu.view")
        XCTAssertLessThan(note.frame.midY, typed.frame.midY)
        XCTAssertLessThan(typed.frame.midY, type.frame.midY)
        XCTAssertLessThan(type.frame.midY, folder.frame.midY)
        XCTAssertLessThan(folder.frame.midY, view.frame.midY)
        XCTAssertLessThan(view.frame.maxY, anchor.minY)
        if UIDevice.current.userInterfaceIdiom == .pad {
            XCTAssertTrue(button("createMenu.template").isHittable)
        }
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = "Browse creation menu"
        shot.lifetime = .keepAlways
        self.add(shot)
        close.tap()
        XCTAssertTrue(close.waitForNonExistence(timeout: 5))
        XCTAssertTrue(add.isHittable)
    }

    func testBrowseCreationFormsCanBeCancelledAndReopened() {
        let forms = [
            ("newType", "type.name", "Done"), ("folder", "file.name", "Cancel"), ("view", "view.name", "Cancel")
        ]
        for (choice, field, cancel) in forms {
            button("sidebar.create").tap()
            button("createMenu." + choice).tap()
            let name = app.textFields[field].firstMatch
            XCTAssertTrue(name.waitForExistence(timeout: 6), field)
            button(cancel).tap()
            XCTAssertTrue(name.waitForNonExistence(timeout: 5))
        }
        button("sidebar.create").tap()
        button("createMenu.note").tap()
        XCTAssertTrue(app.textViews["note-text"].firstMatch.waitForExistence(timeout: 8))
    }

    func testTemplatePickerCanReturnWithoutStartingANote() {
        button("sidebar.create").tap()
        let phone = UIDevice.current.userInterfaceIdiom == .phone
        if phone { button("createMenu.fromType").tap() }
        button("createMenu.template").tap()
        let back = button("createMenu.back")
        XCTAssertEqual(back.label, "Template")
        back.tap()
        if phone { button("createMenu.back").tap() }
        XCTAssertTrue(button("createMenu.note").isHittable)
        button("createMenu.close").tap()
        XCTAssertTrue(button("sidebar.create").isHittable)
    }

    private func button(_ name: String) -> XCUIElement {
        let item = app.buttons[name].firstMatch
        XCTAssertTrue(item.wait(for: \.isHittable, toEqual: true, timeout: 6), name)
        return item
    }
}
