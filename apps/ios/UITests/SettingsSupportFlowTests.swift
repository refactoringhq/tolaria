import XCTest

@MainActor
final class SettingsSupportFlowTests: XCTestCase {
    private let app = XCUIApplication()

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 20))
        app.showVaultSidebar()
        app.buttons["sidebar.settings"].firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Settings"].firstMatch.waitForExistence(timeout: 5))
    }

    func testShortcutsDocumentInspectorAndFindInNote() {
        open("settings.shortcuts")
        XCTAssertTrue(item("shortcut.quickOpen").waitForExistence(timeout: 5))
        XCTAssertTrue(item("shortcut.properties").exists)
        XCTAssertTrue(item("shortcut.find").exists)
        capture("Hardware shortcuts")
    }

    func testPrivateFeedbackStartsEmptyAndRequiresContent() {
        open("settings.help")
        XCTAssertTrue(item("settings.welcomeTour").waitForExistence(timeout: 5))
        item("settings.feedback").tap()
        let draft = item("feedback.draft")
        let save = app.buttons["feedback.save"].firstMatch
        XCTAssertTrue(draft.waitForExistence(timeout: 5))
        XCTAssertFalse(save.isEnabled)
        draft.tap()
        draft.typeText("  ")
        XCTAssertFalse(save.isEnabled)
        draft.typeText("Please improve the toolbar.")
        XCTAssertTrue(save.wait(for: \.isEnabled, toEqual: true, timeout: 5))
        capture("Local feedback draft")
    }

    func testPrivacyKeepsSeparateChoicesWithoutChangingConsent() {
        open("settings.privacy")
        XCTAssertTrue(app.switches["privacy.analytics"].firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(app.switches["privacy.crashes"].firstMatch.exists)
        capture("Privacy choices")
    }

    func testAboutPreviewsTheBuildBeforeCopying() {
        open("settings.about")
        XCTAssertTrue(item("settings-update-build").waitForExistence(timeout: 5))
        XCTAssertTrue(item("settings-update-runtime").label.contains(UIDevice.current.systemVersion))
        XCTAssertTrue(app.buttons["about.copyDiagnostics"].firstMatch.isEnabled)
        capture("About Tolaria")
    }

    private func item(_ identifier: String) -> XCUIElement {
        app.descendants(matching: .any)[identifier].firstMatch
    }

    private func open(_ identifier: String) {
        let form = app.collectionViews.containing(.any, identifier: "settings.releaseChannel").firstMatch
        let link = item(identifier)
        for _ in 0..<4 where !link.isHittable { form.swipeUp(velocity: .slow) }
        XCTAssertTrue(link.wait(for: \.isHittable, toEqual: true, timeout: 5))
        capture("Support")
        link.tap()
    }

    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
