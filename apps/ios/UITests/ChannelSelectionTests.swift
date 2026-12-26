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
        if selection("Alpha").evaluate(with: original) {
            select("Stable", in: original)
        }
        XCTAssertTrue(hasValue("Stable", in: original))
        select("Alpha", in: original)
        app.terminate()
        let reopened = openSettings(tablet: tablet)
        XCTAssertTrue(hasValue("Alpha", in: reopened))
        capture("Saved preference")
        checkDevelopmentBuild()
        select("Stable", in: reopened)
    }

    func testRetrySavesTheFailedChoiceAndKeepsItAfterRelaunch() {
        continueAfterFailure = false
        let device = XCUIDevice.shared
        let previous = device.orientation
        defer { device.orientation = previous }
        let tablet = UIDevice.current.userInterfaceIdiom == .pad
        device.orientation = tablet ? .landscapeLeft : .portrait
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_FAIL_FIRST_SETTINGS_WRITE"] = "1"
        let picker = openSettings(tablet: tablet)
        let alpha = selection("Alpha").evaluate(with: picker)
        let initial = alpha ? "Alpha" : "Stable"
        let proposed = alpha ? "Stable" : "Alpha"
        choose(proposed, in: picker)
        let retry = app.buttons["Retry"].firstMatch
        XCTAssertTrue(retry.waitForExistence(timeout: 5))
        XCTAssertTrue(hasValue(initial, in: picker))
        capture("Settings write interrupted")
        retry.tap()
        XCTAssertTrue(retry.waitForNonExistence(timeout: 5))
        capture("Settings after retry")
        XCTAssertTrue(hasValue(proposed, in: picker))
        app.terminate()
        app.launchEnvironment.removeValue(forKey: "TOLARIA_FAIL_FIRST_SETTINGS_WRITE")
        let reopened = openSettings(tablet: tablet)
        XCTAssertTrue(hasValue(proposed, in: reopened))
        capture("Retried choice after relaunch")
        select(initial, in: reopened)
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
        choose(title, in: picker)
        XCTAssertTrue(hasValue(title, in: picker))
    }

    private func choose(_ title: String, in picker: XCUIElement) {
        picker.tap()
        let choice = app.buttons[title].firstMatch
        XCTAssertTrue(choice.waitForExistence(timeout: 4))
        choice.tap()
    }

    private func selection(_ value: String) -> NSPredicate {
        NSPredicate(format: "value == %@ OR label CONTAINS %@", value, value)
    }

    private func hasValue(_ value: String, in picker: XCUIElement) -> Bool {
        let ready = XCTNSPredicateExpectation(predicate: selection(value), object: picker)
        return XCTWaiter.wait(for: [ready], timeout: 5) == .completed
    }

    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
