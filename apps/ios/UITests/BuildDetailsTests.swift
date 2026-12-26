import XCTest

@MainActor
final class BuildDetailsTests: XCTestCase {
    let app = XCUIApplication()

    func testInstalledIdentitySurvivesSettingsRotation() throws {
        continueAfterFailure = false
        let device = XCUIDevice.shared
        let previous = device.orientation
        defer { device.orientation = previous }
        let tablet = UIDevice.current.userInterfaceIdiom == .pad
        device.orientation = tablet ? .landscapeLeft : .portrait
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let more = app.buttons["library.more"].firstMatch
        XCTAssertTrue(more.waitForExistence(timeout: 12))
        if !tablet { app.navigationBars.buttons.firstMatch.tap() }
        let settings = app.buttons["sidebar.settings"].firstMatch
        XCTAssertTrue(settings.waitForExistence(timeout: 4))
        settings.tap()
        let picker = app.descendants(matching: .any)["settings.releaseChannel"].firstMatch
        XCTAssertTrue(picker.waitForExistence(timeout: 4))
        revealDetails()
        let build = try verifyDetails()
        device.orientation = tablet ? .portrait : .landscapeLeft
        revealDetails()
        XCTAssertEqual(try verifyDetails(), build)
    }

    private func revealDetails() {
        let form = app.collectionViews.containing(.any, identifier: "settings.releaseChannel").firstMatch
        let status = detail("status")
        for _ in 0..<4 where !status.exists || !status.isHittable { form.swipeUp() }
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = "Installed build"
        shot.lifetime = .keepAlways
        add(shot)
    }

    private func detail(_ name: String) -> XCUIElement {
        app.descendants(matching: .any)["settings-update-" + name].firstMatch
    }

    private func verifyDetails() throws -> String {
        let build = detail("build")
        for key in ["build", "running", "runtime", "status"] {
            XCTAssertTrue(detail(key).isHittable, key)
        }
        XCTAssertTrue(build.label.contains("App "))
        XCTAssertTrue(build.label.contains("(build "))
        XCTAssertTrue(detail("runtime").label.contains(UIDevice.current.systemVersion))
        XCTAssertFalse(detail("status").label.contains("Up to date"))
        return build.label
    }
}
