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

    func testVaultContentReusesAllNotesVisibilityWithoutChangingItOnCancel() {
        open("settings.vaultContent")
        let images = app.switches["primaryList.images"].firstMatch
        XCTAssertTrue(images.waitForExistence(timeout: 5))
        let initial = images.value as? String
        images.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
        XCTAssertTrue(item("primaryList.save").isEnabled)
        app.navigationBars.buttons["Cancel"].firstMatch.tap()
        XCTAssertTrue(images.waitForNonExistence(timeout: 5))
        open("settings.vaultContent")
        XCTAssertTrue(images.waitForExistence(timeout: 5))
        XCTAssertEqual(images.value as? String, initial)
        XCTAssertFalse(item("primaryList.save").isEnabled)
        capture("Vault content")
    }

    func testFileExclusionsAndResetRemainDraftsUntilSave() {
        open("settings.vaultContent")
        XCTAssertTrue(app.navigationBars["Vault content"].firstMatch.waitForExistence(timeout: 5))
        let field = item("primaryList.exclusions")
        XCTAssertTrue(field.waitForExistence(timeout: 4))
        let original = field.value as? String
        field.tap()
        field.typeText("Trip/, Copies")
        XCTAssertTrue(item("primaryList.save").isEnabled)
        let reset = item("primaryList.resetFiles")
        XCTAssertTrue(reset.wait(for: \.isHittable, toEqual: true, timeout: 5))
        reset.tap()
        XCTAssertTrue(reset.wait(for: \.isEnabled, toEqual: false, timeout: 5))
        app.navigationBars.buttons["Cancel"].firstMatch.tap()
        XCTAssertTrue(field.waitForNonExistence(timeout: 5))
        open("settings.vaultContent")
        XCTAssertTrue(field.waitForExistence(timeout: 4))
        XCTAssertEqual(field.value as? String, original)
        capture("File visibility")
    }

    func testWritingWorkflowOpensTheScratchEditor() {
        open("settings.writingWorkflow")
        XCTAssertTrue(app.switches["settings.organizeExplicitly"].firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(app.switches["settings.advanceAfterFiling"].firstMatch.exists)
        open("settings.examples")
        XCTAssertTrue(item("note.jump.source").waitForExistence(timeout: 5))
        capture("Writing workflow examples")
    }

    func testExportFolderKeepsAskingAfterCancellingThePicker() {
        open("settings.exportFolder")
        let reset = item("exportFolder.ask")
        XCTAssertTrue(reset.waitForExistence(timeout: 4))
        XCTAssertFalse(reset.isEnabled)
        item("exportFolder.choose").tap()
        let cancel = app.buttons["Cancel"].firstMatch
        XCTAssertTrue(cancel.waitForExistence(timeout: 8))
        cancel.tap()
        XCTAssertTrue(item("exportFolder.choose").wait(for: \.isHittable, toEqual: true, timeout: 5))
        XCTAssertFalse(reset.isEnabled)
        capture("Export destination")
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
        let link = item(identifier)
        // SwiftUI materializes offscreen Form rows only as the sheet scrolls.
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.66))
        let end = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.34))
        for _ in 0..<6 where !link.exists || !link.isHittable {
            start.press(forDuration: 0.05, thenDragTo: end, withVelocity: 650, thenHoldForDuration: 0.1)
        }
        XCTAssertTrue(link.wait(for: \.isHittable, toEqual: true, timeout: 5), identifier)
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
