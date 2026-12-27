import XCTest

@MainActor
final class IndependentFavoriteTests: XCTestCase {
    let app = XCUIApplication()

    func testFavoriteSurvivesRestartBeforeAnUnrelatedReadFailureIsDismissed() throws {
        continueAfterFailure = false
        guard let tag = ProcessInfo.processInfo.environment["TOLARIA_BULK_FIXTURE"] else {
            throw XCTSkip("Requires three disposable Inbox notes and the Debug delay")
        }
        let prefix = "QA Bulk \(tag) "
        let slow = app.buttons["note." + prefix + "A.md"].firstMatch
        let star = app.buttons["note." + prefix + "B.md"].firstMatch
        let fast = app.buttons["note." + prefix + "C.md"].firstMatch
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_DELAYED_FLAG_FAILURE_PATH"] = prefix + "A.md"
        app.launch()
        XCTAssertTrue(slow.waitForExistence(timeout: 20))
        capture("Original Inbox")
        organize(slow)
        favoriteAction(star, "Add to Favorites").tap()
        organize(fast)
        capture("Pending favorite and independent organization")
        XCTAssertTrue(app.alerts.buttons["Done"].firstMatch.waitForExistence(timeout: 12))
        XCTAssertTrue(slow.exists && star.exists && !fast.exists)
        capture("Delayed row returns")
        // Dismissing the error would restart queued work and hide an ordering bug.
        app.terminate()
        app.launch()
        XCTAssertTrue(slow.waitForExistence(timeout: 20))
        XCTAssertFalse(fast.exists)
        capture("Favorite and organized note after restart")
        _ = favoriteAction(star, "Remove from Favorites")
        star.coordinate(withNormalizedOffset: CGVector(dx: 0.15, dy: 0.5)).tap()
        undoLast()
        undoLast()
        app.terminate()
        app.launch()
        XCTAssertTrue(fast.waitForExistence(timeout: 20))
        XCTAssertTrue(slow.exists && star.exists)
        capture("Both undos survive restart")
        _ = favoriteAction(star, "Add to Favorites")
    }

    func testAddingTwoFavoritesAcrossRelaunch() throws {
        try addTwo(interrupt: false)
    }

    func testNewFavoriteAfterReadbackAndDismissalBothFailed() throws {
        try addTwo(interrupt: true)
    }

    private func addTwo(interrupt: Bool) throws {
        continueAfterFailure = false
        guard let tag = ProcessInfo.processInfo.environment["TOLARIA_BULK_FIXTURE"] else {
            throw XCTSkip("Requires an isolated Inbox with two notes and an archived favorite")
        }
        let prefix = "note.QA Bulk \(tag) "
        let first = app.buttons[prefix + "A.md"].firstMatch
        let second = app.buttons[prefix + "B.md"].firstMatch
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        if interrupt {
            app.launchEnvironment["TOLARIA_FAIL_FIRST_LIST_REFRESH"] = "1"
            app.launchEnvironment["TOLARIA_FAIL_FAVORITE_ACK"] = "1"
        }
        app.launch()
        XCTAssertTrue(first.waitForExistence(timeout: 20))
        favoriteAction(first, "Add to Favorites").tap()
        if interrupt { dismissBothFailures() }
        favoriteAction(second, "Add to Favorites").tap()
        let menu = app.buttons["library.more"].firstMatch
        XCTAssertTrue(menu.wait(for: \.isEnabled, toEqual: true, timeout: 5))
        capture("Both favorites saved")
        app.terminate()
        app.launchEnvironment = [:]
        app.launch()
        XCTAssertTrue(first.waitForExistence(timeout: 20))
        capture("Favorites after relaunch")
        checkFavoriteOrder(prefix: "QA Bulk \(tag) ")
        for row in [first, second] {
            _ = favoriteAction(row, "Remove from Favorites")
            row.coordinate(withNormalizedOffset: CGVector(dx: 0.15, dy: 0.5)).tap()
        }
        undoLast()
        undoLast()
        app.terminate()
        app.launch()
        XCTAssertTrue(first.waitForExistence(timeout: 20))
        capture("Original order after both undos")
        _ = favoriteAction(first, "Add to Favorites")
    }

    private func checkFavoriteOrder(prefix: String) {
        let inbox = app.buttons["sidebar.Inbox"].firstMatch
        if UIDevice.current.userInterfaceIdiom == .phone {
            app.navigationBars.buttons.firstMatch.tap()
        } else if !inbox.isHittable {
            app.buttons["tablet.toggleSidebar"].firstMatch.tap()
        }
        let sidebar = app.collectionViews.containing(NSPredicate(format: "identifier == 'sidebar.Inbox'")).firstMatch
        let first = sidebar.buttons[prefix + "A"].firstMatch
        let second = sidebar.buttons[prefix + "B"].firstMatch
        XCTAssertTrue(first.waitForExistence(timeout: 6))
        XCTAssertTrue(second.waitForExistence(timeout: 6))
        capture("Favorite order after restart")
        XCTAssertLessThan(first.frame.midY, second.frame.midY)
        inbox.tap()
    }

    private func dismissBothFailures() {
        let retry = app.alerts.buttons["Retry"].firstMatch
        let done = app.alerts.buttons["Done"].firstMatch
        XCTAssertTrue(retry.waitForExistence(timeout: 6))
        capture("Durable star before readback")
        done.tap()
        XCTAssertTrue(retry.waitForNonExistence(timeout: 6))
        XCTAssertTrue(done.waitForExistence(timeout: 6))
        capture("Readback still unavailable after Done")
        done.tap()
        XCTAssertTrue(done.waitForNonExistence(timeout: 6))
    }

    private func organize(_ row: XCUIElement) {
        XCTAssertTrue(row.waitForExistence(timeout: 4))
        row.swipeLeft(velocity: .fast)
        let action = app.buttons["Mark as Organized"].firstMatch
        if action.exists && action.isHittable { action.tap() }
        XCTAssertTrue(row.waitForNonExistence(timeout: 2))
    }

    private func favoriteAction(_ row: XCUIElement, _ label: String) -> XCUIElement {
        XCTAssertTrue(row.waitForExistence(timeout: 4))
        let start = row.coordinate(withNormalizedOffset: CGVector(dx: 0.85, dy: 0.5))
        let end = row.coordinate(withNormalizedOffset: CGVector(dx: 0.43, dy: 0.5))
        start.press(forDuration: 0.05, thenDragTo: end, withVelocity: .default, thenHoldForDuration: 0.15)
        let button = app.buttons[label].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 2))
        return button
    }

    private func undoLast() {
        let menu = app.buttons["library.more"].firstMatch
        XCTAssertTrue(menu.wait(for: \.isEnabled, toEqual: true, timeout: 5))
        menu.tap()
        let button = app.buttons["Undo"].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 4))
        XCTAssertTrue(button.isEnabled)
        button.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
