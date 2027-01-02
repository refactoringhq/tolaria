import XCTest

@MainActor
final class ToolbarTargetTests: XCTestCase {
    let app = XCUIApplication()
    private var tablet: Bool { UIDevice.current.userInterfaceIdiom == .pad }

    func testNavigationAndPropertiesTargets() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_TOOLBAR_FIXTURE"] == "1",
                          "Requires a disposable Inbox containing Current.md")
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let row = app.buttons["note.Current.md"].firstMatch
        guard row.waitForExistence(timeout: 20) else { return XCTFail("Missing fixture") }
        if tablet {
            let hide = button("tablet.hideSidebar")
            check([hide.isHittable ? hide : button("tablet.toggleSidebar"), button("tablet.toggleList")])
        }
        let switcher = app.showVaultSidebar()
        capture("Sidebar controls")
        check([button("sidebar.settings"), switcher])
        if tablet {
            check([button("tablet.hideSidebar")])
            XCTAssertTrue(button("tablet.toggleSidebar").waitForNonExistence(timeout: 2))
        }
        app.showInboxFromSidebar()
        XCTAssertTrue(row.wait(for: \.isHittable, toEqual: true, timeout: 6))
        row.tap()
        let info = app.buttons["note.properties"].firstMatch
        XCTAssertTrue(info.wait(for: \.isHittable, toEqual: true, timeout: 6))
        info.tap()
        let close = button("inspector.close")
        XCTAssertTrue(close.wait(for: \.isHittable, toEqual: true, timeout: 6))
        capture("Properties controls")
        check([close, button(tablet ? "inspector.add" : "inspector.resize")])
        close.tap()
        XCTAssertTrue(close.waitForNonExistence(timeout: 5))
        XCTAssertTrue(app.textViews["note-text"].firstMatch.exists)
    }

    private func button(_ id: String) -> XCUIElement {
        app.buttons[id].firstMatch
    }

    private func check(_ controls: [XCUIElement]) {
        var previous: CGRect?
        for item in controls {
            let id = item.identifier
            XCTAssertTrue(item.isHittable, id)
            let frame = item.frame
            // XCTest can return 43.999999999999986 for a 44-point navigation item.
            XCTAssertGreaterThanOrEqual(min(frame.width, frame.height), 44 - 0.001, id)
            if let previous { XCTAssertFalse(previous.intersects(frame), id) }
            previous = frame
        }
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
