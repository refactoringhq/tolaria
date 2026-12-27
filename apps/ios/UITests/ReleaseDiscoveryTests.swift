#if DEBUG && targetEnvironment(simulator)
import XCTest

@MainActor
final class ReleaseDiscoveryTests: XCTestCase {
    let app = XCUIApplication()

    func testOfferCancellationOfflineAndRetry() {
        continueAfterFailure = false
        let device = XCUIDevice.shared
        let previous = device.orientation
        defer { device.orientation = previous }
        let tablet = UIDevice.current.userInterfaceIdiom == .pad
        device.orientation = tablet ? .landscapeLeft : .portrait
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_RELEASE_SCENARIO"] = "interrupted"
        app.launch()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 20))
        if !tablet { app.navigationBars.buttons.firstMatch.tap() }
        let settings = app.buttons["sidebar.settings"].firstMatch
        XCTAssertTrue(settings.waitForExistence(timeout: 6))
        settings.tap()
        let channel = app.descendants(matching: .any)["settings.releaseChannel"].firstMatch
        XCTAssertTrue(channel.waitForExistence(timeout: 6))
        let install = app.buttons["settings-update-apply"].firstMatch
        let check = app.buttons["settings-update-check"].firstMatch
        let form = app.collectionViews.containing(.any, identifier: "settings.releaseChannel").firstMatch
        for _ in 0..<2 where !install.isHittable { form.swipeUp() }
        capture("Release channel and available actions")
        XCTAssertTrue(install.waitForExistence(timeout: 5))
        let stamp = app.staticTexts["settings-update-checked"].firstMatch
        XCTAssertTrue(stamp.exists)
        let previousCheck = stamp.label
        install.tap()
        let cancel = app.alerts.buttons["Cancel"].firstMatch
        XCTAssertTrue(cancel.waitForExistence(timeout: 5))
        capture("Review destination")
        cancel.tap()
        XCTAssertTrue(cancel.waitForNonExistence(timeout: 4))
        XCTAssertTrue(install.exists)
        check.tap()
        let offline = app.staticTexts["No internet connection"].firstMatch
        XCTAssertTrue(offline.waitForExistence(timeout: 6))
        XCTAssertEqual(stamp.label, previousCheck)
        XCTAssertFalse(install.exists)
        capture("Offline with last successful check")
        check.tap()
        XCTAssertTrue(install.waitForExistence(timeout: 7))
        capture("Offer after retry")
        checkFailedHandoff(install)
    }

    private func checkFailedHandoff(_ install: XCUIElement) {
        install.tap()
        let approve = app.alerts.buttons["TestFlight"].firstMatch
        XCTAssertTrue(approve.waitForExistence(timeout: 5))
        approve.tap()
        let error = app.alerts.staticTexts["Could not update. Your notes are unchanged."].firstMatch
        XCTAssertTrue(error.waitForExistence(timeout: 8))
        capture("Unavailable installation service")
        app.alerts.buttons["Done"].firstMatch.tap()
        XCTAssertTrue(error.waitForNonExistence(timeout: 4))
        XCTAssertTrue(install.isEnabled)
    }

    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
#endif
