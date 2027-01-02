import XCTest

@MainActor
final class NoteWidthTests: XCTestCase {
    let app = XCUIApplication()
    private var phone: Bool { UIDevice.current.userInterfaceIdiom == .phone }
    private var input: XCUIElement { app.textViews["note-text"].firstMatch }
    private var settings: XCUIElement {
        app.descendants(matching: .any)["settings.noteWidth.default"].firstMatch
    }

    override func setUpWithError() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_WIDTH_FIXTURE"] == "1")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        launch()
    }

    func testNoteMenuOffersAnOverrideAndCanReturnToTheVaultDefault() {
        open("Atlas")
        appearance()
        tap("Note width")
        XCTAssertTrue(button("Default").waitForExistence(timeout: 5))
        capture("Inherited width and available overrides")
        tap("Wide")
        appearance()
        tap("Note width")
        XCTAssertTrue(button("Wide").isSelected)
        tap("Default")
        appearance()
        tap("Note width")
        XCTAssertTrue(button("Default").isSelected)
        capture("Restored inheritance")
    }

    func testVaultWidthWithExplicitOverride() {
        openSettings()
        verifySetting("Normal")
        capture("Original default")
        settings.tap()
        tap("Wide")
        verifySetting("Wide")
        capture("New default")
        launch()
        openSettings()
        verifySetting("Wide")
        capture("Saved width after restart")
        settings.tap()
        tap("Wide")
        verifySetting("Wide")
        capture("Same default selected again")
        launch()
        open("Atlas")
        capture("Inherited wide editor")
        appearance()
        XCTAssertFalse(button("Default note width").exists)
        capture("Inherited wide menu")
        launch()
        open("Beach")
        capture("Pinned normal editor")
        appearance()
        XCTAssertFalse(button("Normal").exists)
        capture("Pinned normal menu")
        launch()
        tap("library.more")
        tap("Undo")
        XCTAssertTrue(button("library.more").wait(for: \.isEnabled, toEqual: true, timeout: 6))
        launch()
        openSettings()
        verifySetting("Normal")
        capture("Default after Undo")
    }

    private func launch() {
        if app.state != .notRunning { app.terminate() }
        app.launch()
        XCTAssertTrue(button("note.Atlas.md").waitForExistence(timeout: 20))
    }

    private func open(_ name: String) {
        tap("note." + name + ".md")
        XCTAssertTrue(input.waitForExistence(timeout: 8))
        XCTAssertTrue((input.value as? String)?.contains("Launch meeting") == true)
    }

    private func appearance() {
        tap("note.more")
        tap("Appearance")
        XCTAssertTrue(button("note.icon.set").waitForExistence(timeout: 5))
    }

    private func openSettings() {
        capture("Show sidebar")
        if phone {
            app.navigationBars.buttons.firstMatch.tap()
        } else if !button("sidebar.settings").isHittable {
            tap("tablet.toggleSidebar")
        }
        let gear = button("sidebar.settings")
        XCTAssertTrue(gear.waitForExistence(timeout: 5))
        capture("Sidebar before settings")
        tap("sidebar.settings")
        XCTAssertTrue(settings.waitForExistence(timeout: 5))
    }

    private func verifySetting(_ name: String) {
        let condition = NSPredicate(format: "value == %@ OR label CONTAINS %@", name, name)
        let ready = XCTNSPredicateExpectation(predicate: condition, object: settings)
        XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 5), .completed)
    }

    private func button(_ name: String) -> XCUIElement { app.buttons[name].firstMatch }

    private func tap(_ name: String) {
        let target = button(name)
        XCTAssertTrue(target.wait(for: \.isHittable, toEqual: true, timeout: 5), name)
        target.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
