import XCTest

@MainActor
final class ChannelSelectionTests: XCTestCase {
    let app = XCUIApplication()

    func testAlphaPreferenceSurvivesRelaunchWithoutChangingTheInstalledBuild() {
        continueAfterFailure = false
        let device = XCUIDevice.shared
        let previous = device.orientation
        defer { device.orientation = previous }
        let tablet = UIDevice.current.userInterfaceIdiom == .pad
        device.orientation = tablet ? .landscapeLeft : .portrait
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        let original = openSettings(tablet: tablet)
        if original.value as? String == "Alpha" { select("Stable", in: original) }
        XCTAssertTrue(hasValue("Stable", in: original))
        select("Alpha", in: original)
        app.terminate()
        let reopened = openSettings(tablet: tablet)
        XCTAssertTrue(hasValue("Alpha", in: reopened))
        capture("Saved preference")
        checkDevelopmentBuild()
        for _ in 0..<4 where !reopened.exists || !reopened.isHittable { settingsForm.swipeDown() }
        select("Stable", in: reopened)
    }

    private var settingsForm: XCUIElement {
        app.collectionViews.containing(.any, identifier: "settings.releaseChannel").firstMatch
    }

    private func checkDevelopmentBuild() {
        let form = settingsForm
        let status = element("settings-update-status")
        for _ in 0..<4 where !status.exists || !status.isHittable { form.swipeUp() }
        XCTAssertEqual(element("settings-update-running").label, "Development build")
        XCTAssertEqual(status.label, "Updates are available in installed release builds.")
        capture("Installed build")
    }

    private func openSettings(tablet: Bool) -> XCUIElement {
        app.launch()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 20))
        if !tablet { app.navigationBars.buttons.firstMatch.tap() }
        let settings = app.buttons["sidebar.settings"].firstMatch
        XCTAssertTrue(settings.waitForExistence(timeout: 5))
        settings.tap()
        let picker = element("settings.releaseChannel")
        XCTAssertTrue(picker.waitForExistence(timeout: 5))
        return picker
    }

    private func element(_ id: String) -> XCUIElement {
        app.descendants(matching: .any)[id].firstMatch
    }

    private func select(_ title: String, in picker: XCUIElement) {
        picker.tap()
        let choice = app.buttons[title].firstMatch
        XCTAssertTrue(choice.waitForExistence(timeout: 4))
        choice.tap()
        XCTAssertTrue(hasValue(title, in: picker))
    }

    private func hasValue(_ value: String, in picker: XCUIElement) -> Bool {
        let condition = NSPredicate(format: "value == %@ OR label CONTAINS %@", value, value)
        let ready = XCTNSPredicateExpectation(predicate: condition, object: picker)
        return XCTWaiter.wait(for: [ready], timeout: 5) == .completed
    }

    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
