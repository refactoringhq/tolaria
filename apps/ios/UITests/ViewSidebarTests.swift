import XCTest

@MainActor
final class ViewSidebarTests: XCTestCase {
    let app = XCUIApplication()
    var phone: Bool { UIDevice.current.userInterfaceIdiom == .phone }
    var inbox: XCUIElement { button("sidebar.Inbox") }
    var active: XCUIElement { button("view.views/open.yml") }
    var completed: XCUIElement { button("view..laputa/views/done.yaml") }
    var all: XCUIElement { button("view.views/all.yml") }
    var atlas: XCUIElement { button("note.Atlas.md") }
    var beach: XCUIElement { button("note.Beach.md") }

    func testDuplicateNamesReorderAndUndo() throws {
        try start()
        capture("Original saved views")
        XCTAssertTrue(active.label.contains("open.yml"))
        XCTAssertTrue(completed.label.contains("done.yaml"))
        XCTAssertLessThan(active.frame.midY, completed.frame.midY)
        completed.press(forDuration: 0.8)
        tap("Move view up")
        XCTAssertTrue(button("Move view up").waitForNonExistence(timeout: 5))
        XCTAssertLessThan(completed.frame.midY, active.frame.midY)
        capture("Moved view")
        relaunch()
        sidebar()
        capture("Saved views after restart")
        XCTAssertLessThan(completed.frame.midY, active.frame.midY)
        XCTAssertLessThan(active.frame.midY, all.frame.midY)
        completed.press(forDuration: 0.8)
        let earlier = button("Move view up")
        XCTAssertTrue(button("Move view down").waitForExistence(timeout: 5))
        XCTAssertFalse(earlier.exists && earlier.isEnabled)
        capture("First position")
        dismissPopover()
        completed.tap()
        XCTAssertTrue(atlas.waitForNonExistence(timeout: 6))
        XCTAssertTrue(beach.exists)
        capture("Reordered view membership")
        undo()
        relaunch()
        sidebar()
        capture("Original order restored")
        XCTAssertLessThan(active.frame.midY, completed.frame.midY)
    }

    func testDeleteSelectedViewAndRestoreAfterRestart() throws {
        try start()
        completed.tap()
        XCTAssertTrue(atlas.waitForNonExistence(timeout: 6))
        XCTAssertTrue(beach.exists)
        sidebar()
        XCTAssertTrue(completed.isSelected)
        confirmDelete()
        if phone { tap("Cancel") } else { dismissPopover() }
        XCTAssertTrue(completed.wait(for: \.isHittable, toEqual: true, timeout: 5))
        capture("Cancelled deletion")
        confirmDelete()
        tap("Delete view")
        XCTAssertTrue(completed.waitForNonExistence(timeout: 6))
        XCTAssertTrue(active.exists)
        capture("Selection after deletion")
        XCTAssertTrue(button("sidebar.All Notes").isSelected)
        relaunch()
        sidebar()
        capture("Saved views after restart")
        XCTAssertFalse(completed.exists)
        XCTAssertTrue(active.exists)
        inbox.tap()
        undo()
        relaunch()
        sidebar()
        capture("Restored legacy view")
        XCTAssertTrue(completed.exists)
        XCTAssertLessThan(active.frame.midY, completed.frame.midY)
        XCTAssertLessThan(completed.frame.midY, all.frame.midY)
        completed.tap()
        XCTAssertTrue(atlas.waitForNonExistence(timeout: 6))
        XCTAssertTrue(beach.exists)
    }

    private func confirmDelete() {
        let anchor = completed.frame
        completed.press(forDuration: 0.8)
        tap("Delete view")
        let detail = app.staticTexts[".laputa/views/done.yaml"].firstMatch
        XCTAssertTrue(detail.waitForExistence(timeout: 5))
        capture("Confirm selected file")
        if !phone {
            let frame = button("Delete view").frame
            XCTAssertFalse(anchor.intersects(frame))
            XCTAssertLessThan(abs(anchor.midY - frame.midY), 190)
        }
    }

    func start() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_VIEW_FIXTURE"] == "1")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(atlas.waitForExistence(timeout: 20))
        sidebar()
        XCTAssertTrue(completed.waitForExistence(timeout: 5))
    }

    func relaunch() {
        app.terminate()
        app.launch()
        XCTAssertTrue(beach.waitForExistence(timeout: 20))
    }

    func sidebar() {
        if phone {
            app.navigationBars.buttons.firstMatch.tap()
        } else if !inbox.isHittable {
            tap("tablet.toggleSidebar")
        }
        XCTAssertTrue(active.waitForExistence(timeout: 6))
    }

    func undo() {
        tap("library.more")
        tap("Undo")
        XCTAssertTrue(button("library.more").wait(for: \.isEnabled, toEqual: true, timeout: 6))
    }

    func dismissPopover() {
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.87, dy: 0.08)).tap()
    }

    func button(_ name: String) -> XCUIElement { app.buttons[name].firstMatch }

    func tap(_ name: String) {
        let target = button(name)
        XCTAssertTrue(target.wait(for: \.isHittable, toEqual: true, timeout: 6), name)
        target.tap()
    }

    func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
