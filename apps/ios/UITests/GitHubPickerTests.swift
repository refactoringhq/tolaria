import XCTest

@MainActor
final class GitHubPickerTests: XCTestCase {
    private let app = XCUIApplication()

    func testSearchAcrossOwnersAndConfirmBeforeCloning() {
        openPicker("catalog")
        let search = app.searchFields.firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["github.repo.1"].waitForExistence(timeout: 8))
        capture("Repository list")
        search.tap()
        search.typeText("atlas north")
        let result = app.buttons["github.repo.4"]
        XCTAssertTrue(result.waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["github.repo.1"].waitForNonExistence(timeout: 5))
        capture("Filtered repositories")
        result.tap()
        let clone = app.buttons["Clone and open"].firstMatch
        XCTAssertTrue(clone.waitForExistence(timeout: 5))
        capture("Confirm clone")
        app.buttons["Cancel"].firstMatch.tap()
        XCTAssertTrue(clone.waitForNonExistence(timeout: 5))
        search.tap()
        search.typeText(" missing")
        let none = app.staticTexts["No repositories match your search."].firstMatch
        XCTAssertTrue(none.waitForExistence(timeout: 5))
        capture("No matching repository")
    }

    func testEmptyCatalogAndURLAlternative() {
        openPicker("empty")
        let access = app.buttons["Configure repositories on GitHub"].firstMatch
        XCTAssertTrue(access.waitForExistence(timeout: 8))
        XCTAssertTrue(app.buttons["github.reload"].firstMatch.isHittable)
        capture("No repositories available")
        app.buttons["GitHub repository URL"].firstMatch.tap()
        let field = app.textFields["github.url"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["Clone and open"].firstMatch.isEnabled)
        field.tap()
        field.typeText("https://github.com/north/atlas")
        XCTAssertTrue(app.buttons["Clone and open"].firstMatch.isEnabled)
        capture("Clone by URL")
    }

    func testRepositoryFailureCanRetryWithoutSigningInAgain() {
        openPicker("retry")
        let retry = app.buttons["github.reload"].firstMatch
        XCTAssertTrue(retry.waitForExistence(timeout: 10))
        capture("Repository error")
        retry.tap()
        XCTAssertTrue(app.buttons["github.repo.1"].waitForExistence(timeout: 8))
    }

    func testRepositorySearchLeavesRoomForResultWithAccessibilityText() throws {
        openPicker("catalog", largeText: true)
        let search = app.searchFields.firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 10))
        let account = app.buttons["github.account"].firstMatch
        XCTAssertTrue(account.waitForExistence(timeout: 7))
        capture("Account with accessibility text")
        search.tap()
        search.typeText("archive research")
        let result = app.buttons["github.repo.5"].firstMatch
        XCTAssertTrue(result.waitForExistence(timeout: 7))
        XCTAssertTrue(app.buttons["github.repo.6"].firstMatch.waitForNonExistence(timeout: 5))
        XCTAssertEqual(result.label, "field-research/observations-archive")
        XCTAssertEqual(result.value as? String, "Private repository")
        let keyboard = app.keyboards.firstMatch
        let bottom = keyboard.exists ? keyboard.frame.minY : app.frame.maxY
        let row = result.frame
        print("Repository", row, "search", search.frame, "keyboard top", bottom)
        capture("Matching repository with accessibility text")
        XCTAssertGreaterThanOrEqual(row.minY, search.frame.maxY - 1)
        XCTAssertLessThanOrEqual(row.maxY, bottom + 1)
        XCTAssertTrue(result.isHittable)
        try app.performAccessibilityAudit(for: .textClipped)
        result.tap()
        let alert = app.alerts.firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 5))
        capture("Private repository confirmation")
        alert.buttons["Cancel"].tap()
        XCTAssertTrue(alert.waitForNonExistence(timeout: 6))
        app.buttons["Cancel"].firstMatch.tap()
        XCTAssertTrue(account.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCTAssertTrue(app.buttons["GitHub repository URL"].firstMatch.isHittable)
    }

    func testArrowKeysReviewTheChosenOwnerBeforeCloning() {
        openPicker("catalog")
        let search = app.searchFields.firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 8))
        search.tap()
        search.typeText("archive")
        let first = app.buttons["github.repo.5"].firstMatch
        let second = app.buttons["github.repo.6"].firstMatch
        XCTAssertTrue(second.waitForExistence(timeout: 5))
        search.typeKey(.downArrow, modifierFlags: [])
        capture("Keyboard selection across owners")
        XCTAssertTrue(second.wait(for: \.isSelected, toEqual: true, timeout: 4))
        XCTAssertFalse(first.isSelected)
        search.typeKey(.upArrow, modifierFlags: [])
        XCTAssertTrue(first.wait(for: \.isSelected, toEqual: true, timeout: 4))
        search.typeKey(.downArrow, modifierFlags: [])
        XCTAssertTrue(second.wait(for: \.isSelected, toEqual: true, timeout: 4))
        search.typeText("\n")
        let review = app.alerts["studio/observations-archive"].firstMatch
        XCTAssertTrue(review.waitForExistence(timeout: 6))
        XCTAssertTrue(review.buttons["Clone and open"].isHittable)
        XCTAssertTrue(review.staticTexts["Public repository"].exists)
        capture("Keyboard review before cloning")
        review.buttons["Cancel"].tap()
        XCTAssertTrue(review.waitForNonExistence(timeout: 5))
        XCTAssertTrue(search.isHittable)
        let receipt = app.staticTexts["github.fixture.clones"].firstMatch
        XCTAssertFalse(receipt.exists)
        second.tap()
        XCTAssertTrue(review.waitForExistence(timeout: 5))
        review.buttons["Clone and open"].tap()
        XCTAssertTrue(receipt.waitForExistence(timeout: 5))
        XCTAssertEqual(receipt.label, "https://github.com/studio/observations-archive.git")
    }

    func testRefiningRepositorySearchResetsSelectionAndKeepsManualURL() {
        openPicker("catalog")
        let manual = app.buttons["GitHub repository URL"].firstMatch
        XCTAssertTrue(manual.waitForExistence(timeout: 8))
        manual.tap()
        let field = app.textFields["github.url"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        let url = "https://github.com/north/atlas"
        field.tap()
        field.typeText(url)
        let search = app.searchFields.firstMatch
        search.tap()
        search.typeText("archive")
        search.typeKey(.downArrow, modifierFlags: [])
        let second = app.buttons["github.repo.6"].firstMatch
        XCTAssertTrue(second.wait(for: \.isSelected, toEqual: true, timeout: 4))
        search.typeText(" research")
        XCTAssertTrue(second.waitForNonExistence(timeout: 4))
        let first = app.buttons["github.repo.5"].firstMatch
        XCTAssertTrue(first.wait(for: \.isSelected, toEqual: true, timeout: 4))
        // Switch XCTest from software typing back to hardware key events.
        search.typeKey(.leftArrow, modifierFlags: [])
        app.typeKey(".", modifierFlags: .command)
        XCTAssertTrue(field.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCTAssertEqual(field.value as? String, url)
        XCTAssertFalse(app.alerts.firstMatch.exists)
        capture("Manual URL after keyboard dismissal")
    }

    private func openPicker(_ fixture: String, largeText: Bool = false) {
        continueAfterFailure = false
        app.launchEnvironment["TOLARIA_TEST_GITHUB"] = fixture
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        if largeText {
            app.launchArguments += ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityL"]
        }
        app.launch()
        let sync = app.navigationBars.buttons["sync.status"].firstMatch
        XCTAssertTrue(sync.waitForExistence(timeout: 20))
        sync.tap()
        let github = app.buttons["vault.github"].firstMatch
        XCTAssertTrue(github.waitForExistence(timeout: 8))
        capture("Vault rows")
        github.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
