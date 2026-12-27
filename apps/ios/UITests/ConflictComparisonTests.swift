import XCTest

/// Opt in with fresh local and linked folders containing different additions
/// to the same three paths. The host checks both trees after publication.
@MainActor
final class ConflictComparisonTests: XCTestCase {
    let app = XCUIApplication()
    private var files: XCUIElement { app.buttons["conflict.files"].firstMatch }
    private var choice: XCUIElement { app.buttons["conflict.choice"].firstMatch }
    private var apply: XCUIElement { app.buttons["Apply choices and continue"].firstMatch }
    private var local: XCUIElement { app.staticTexts["This device"].firstMatch }
    private var remote: XCUIElement { app.staticTexts["Other version"].firstMatch }

    func testChoosePerFileAndApply() throws {
        try launch()
        XCTAssertTrue(local.waitForExistence(timeout: 10))
        capture("Comparing the first file")
        XCTAssertTrue(files.exists)
        XCTAssertTrue(remote.isHittable)
        if files.frame.width >= 465 {
            XCTAssertEqual(local.frame.midY, remote.frame.midY, accuracy: 3)
            XCTAssertLessThan(local.frame.maxX, remote.frame.minX)
        } else {
            XCTAssertLessThan(local.frame.maxY, remote.frame.minY)
        }
        XCTAssertFalse(apply.isEnabled)
        choose("Keep both")
        select("Plans/Brief.md", captureMenu: true)
        XCTAssertTrue(app.staticTexts["Draft with Sam"].firstMatch.waitForExistence(timeout: 4))
        choose("Other version")
        select("Notes/Brief.md")
        XCTAssertTrue(choice.label.contains("Keep both") || (choice.value as? String) == "Keep both")
        select("Schedule.md")
        XCTAssertFalse(apply.isEnabled)
        choose("This device")
        XCTAssertTrue(apply.wait(for: \.isEnabled, toEqual: true, timeout: 5))
        capture("All choices made")
        apply.tap()
        XCTAssertTrue(app.staticTexts["Saved to folder"].firstMatch.waitForExistence(timeout: 35))
        capture("Saved to both folders")
    }

    /// A signed-out, clean checkout whose local and remote commits changed
    /// the same line. Dismiss without applying. The host checks both Git tips.
    func testGitComparisonDoesNotSubmitOnDismissal() throws {
        let environment = ProcessInfo.processInfo.environment
        try XCTSkipUnless(environment["TOLARIA_CONFLICT_FIXTURE"] == "public-divergence")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let cloud = app.buttons["sync.status"].firstMatch
        XCTAssertTrue(cloud.waitForExistence(timeout: 20))
        cloud.tap()
        let sync = app.buttons["git.sync"].firstMatch
        XCTAssertTrue(sync.waitForExistence(timeout: 8))
        sync.tap()
        XCTAssertTrue(local.waitForExistence(timeout: 60))
        XCTAssertTrue(remote.isHittable)
        capture("Git versions")
        let shortText = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH '# Local project guide'"))
        XCTAssertTrue(shortText.firstMatch.exists)
        XCTAssertLessThan(shortText.firstMatch.frame.minY - local.frame.maxY, 20)
        XCTAssertFalse(files.exists)
        XCTAssertFalse(apply.isEnabled)
        choose("Keep both")
        XCTAssertTrue(apply.wait(for: \.isEnabled, toEqual: true, timeout: 5))
        capture("Git choice pending")
        app.buttons["Done"].firstMatch.tap()
        XCTAssertTrue(cloud.waitForExistence(timeout: 5))
        cloud.tap()
        XCTAssertTrue(local.waitForExistence(timeout: 8))
        XCTAssertFalse(apply.isEnabled)
        capture("Git choice discarded")
    }

    func testAccessibilityComparison() throws {
        app.launchArguments = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityL"]
        try launch()
        XCTAssertTrue(local.waitForExistence(timeout: 10))
        XCTAssertTrue(files.isHittable)
        XCTAssertGreaterThanOrEqual(files.frame.height, 44)
        capture("Large text file menu")
        select("Plans/Brief.md", captureMenu: true)
        XCTAssertTrue(remote.waitForExistence(timeout: 5))
        XCTAssertLessThan(local.frame.maxY, remote.frame.minY)
        if !choice.isHittable { local.swipeUp() }
        XCTAssertTrue(choice.wait(for: \.isHittable, toEqual: true, timeout: 5))
        capture("Large text choice")
        choose("Keep both")
        XCTAssertFalse(apply.isEnabled)
        app.buttons["Done"].firstMatch.tap()
        XCTAssertTrue(app.buttons["sync.status"].firstMatch.waitForExistence(timeout: 8))
    }

    private func launch() throws {
        let environment = ProcessInfo.processInfo.environment
        try XCTSkipUnless(environment["TOLARIA_CONFLICT_FIXTURE"] == "three-additions")
        continueAfterFailure = false
        app.launchArguments += ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let review = app.buttons["vault-notice-manage"].firstMatch
        XCTAssertTrue(review.waitForExistence(timeout: 25))
        XCTAssertTrue(review.wait(for: \.isHittable, toEqual: true, timeout: 5))
        capture("Conflict notice")
        review.tap()
    }

    private func select(_ path: String, captureMenu: Bool = false) {
        XCTAssertTrue(files.wait(for: \.isHittable, toEqual: true, timeout: 5))
        files.tap()
        let item = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", path)).firstMatch
        let found = item.waitForExistence(timeout: 5)
        if !found { capture("Unavailable file menu") }
        XCTAssertTrue(found)
        if captureMenu { capture("File choices") }
        item.tap()
        XCTAssertTrue(files.wait(for: \.isHittable, toEqual: true, timeout: 5))
    }

    private func choose(_ label: String) {
        XCTAssertTrue(choice.wait(for: \.isHittable, toEqual: true, timeout: 5))
        choice.tap()
        let action = app.buttons[label].firstMatch
        XCTAssertTrue(action.waitForExistence(timeout: 5))
        action.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
