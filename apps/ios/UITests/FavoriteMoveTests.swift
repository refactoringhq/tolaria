import XCTest

@MainActor
final class FavoriteMoveTests: XCTestCase {
    let app = XCUIApplication()
    private var inbox: XCUIElement { app.buttons["sidebar.Inbox"].firstMatch }
    private var sidebar: XCUIElement {
        app.collectionViews.containing(NSPredicate(format: "identifier == 'sidebar.Inbox'")).firstMatch
    }

    func testReorderBeforeUnrelatedFailureIsDismissed() throws {
        try exercise(delay: true)
    }

    func testReorderAndUndoAcrossLaunches() throws {
        try exercise()
    }

    func testRetryAfterPublishedReorder() throws {
        try exercise(interrupt: true)
    }

    private func exercise(delay: Bool = false, interrupt: Bool = false) throws {
        continueAfterFailure = false
        guard let tag = ProcessInfo.processInfo.environment["TOLARIA_ORDER_FIXTURE"] else {
            throw XCTSkip("Requires a disposable Inbox with two favorites")
        }
        let prefix = "QA Bulk \(tag) "
        let slow = app.buttons["note." + prefix + "A.md"].firstMatch
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        if delay { app.launchEnvironment["TOLARIA_DELAYED_FLAG_FAILURE_PATH"] = prefix + "A.md" }
        if interrupt { app.launchEnvironment["TOLARIA_FAIL_FIRST_LIST_REFRESH"] = "1" }
        app.launch()
        XCTAssertTrue(slow.waitForExistence(timeout: 20))
        if delay { holdUnrelatedNote(slow) }
        openSidebar()
        if delay { capture("Original favorites") } else { check(prefix, ordered: false, name: "Original favorites") }
        moveUp(prefix + "C", interrupt: interrupt)
        verifyPersistence(prefix, delay: delay, slow: slow)
    }

    private func moveUp(_ title: String, interrupt: Bool) {
        let row = sidebar.buttons[title].firstMatch
        row.press(forDuration: 0.8)
        let command = app.buttons["Move favorite up"].firstMatch
        XCTAssertTrue(command.exists || command.waitForExistence(timeout: 3))
        capture("Move command")
        command.tap()
        if interrupt {
            let retry = app.alerts.buttons["Retry"].firstMatch
            XCTAssertTrue(retry.waitForExistence(timeout: 6))
            capture("Interrupted after publication")
            retry.tap()
            XCTAssertTrue(retry.waitForNonExistence(timeout: 5))
        }
    }

    private func verifyPersistence(_ prefix: String, delay: Bool, slow: XCUIElement) {
        if delay {
            XCTAssertTrue(app.alerts.buttons["Done"].firstMatch.waitForExistence(timeout: 12))
            capture("Unrelated failure before restart")
        } else {
            check(prefix, ordered: true, name: "Reordered favorites")
        }
        // Do not dismiss the error. A waiting reorder must have reached disk already.
        relaunch(slow)
        openSidebar()
        check(prefix, ordered: true, name: "Saved order after restart")
        inbox.tap()
        undo()
        relaunch(slow)
        openSidebar()
        check(prefix, ordered: false, name: "Restored favorites")
    }

    func testDuplicateTitlesKeepTheirPathsAndRespectBothBoundaries() throws {
        continueAfterFailure = false
        guard let tag = ProcessInfo.processInfo.environment["TOLARIA_DUPLICATE_ORDER_FIXTURE"] else {
            throw XCTSkip("Requires two favorites titled Review at separate paths")
        }
        let row = app.buttons["note.QA Bulk " + tag + " A.md"].firstMatch
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(row.waitForExistence(timeout: 20))
        openSidebar()
        capture("Original duplicate titles")
        let first = sidebar.buttons["sidebar.favorite.QA Bulk " + tag + " B.md"].firstMatch
        let last = sidebar.buttons["sidebar.favorite.QA Bulk " + tag + " C.md"].firstMatch
        XCTAssertTrue(first.waitForExistence(timeout: 4))
        XCTAssertTrue(last.waitForExistence(timeout: 4))
        XCTAssertLessThan(first.frame.midY, last.frame.midY)
        XCTAssertTrue(first.label.contains("Review") && first.label.contains("B.md"))
        XCTAssertTrue(last.label.contains("Review") && last.label.contains("C.md"))
        moveLastDuplicate(last)
        relaunch(row)
        openSidebar()
        XCTAssertLessThan(last.frame.midY, first.frame.midY)
        capture("Saved order after restart")
        checkFirstDuplicate(last)
        inbox.tap()
        undo()
        relaunch(row)
        openSidebar()
        XCTAssertLessThan(first.frame.midY, last.frame.midY)
        capture("Restored favorites")
    }

    private func moveLastDuplicate(_ last: XCUIElement) {
        last.press(forDuration: 0.8)
        let earlier = app.buttons["Move favorite up"].firstMatch
        let later = app.buttons["Move favorite down"].firstMatch
        XCTAssertTrue(earlier.waitForExistence(timeout: 4))
        XCTAssertFalse(later.exists)
        capture("Last duplicate can move up only")
        earlier.tap()
        XCTAssertTrue(earlier.waitForNonExistence(timeout: 5))
        inbox.tap()
        let menu = app.buttons["library.more"].firstMatch
        XCTAssertTrue(menu.wait(for: \.isEnabled, toEqual: true, timeout: 5))
    }

    private func checkFirstDuplicate(_ last: XCUIElement) {
        let earlier = app.buttons["Move favorite up"].firstMatch
        let later = app.buttons["Move favorite down"].firstMatch
        last.press(forDuration: 0.8)
        XCTAssertTrue(later.waitForExistence(timeout: 4))
        XCTAssertFalse(earlier.exists)
        capture("First duplicate can move down only")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.85, dy: 0.08)).tap()
        XCTAssertTrue(later.waitForNonExistence(timeout: 5))
    }

    private func holdUnrelatedNote(_ row: XCUIElement) {
        row.swipeLeft(velocity: .fast)
        let button = app.buttons["Mark as Organized"].firstMatch
        if button.exists && button.isHittable { button.tap() }
        XCTAssertTrue(row.waitForNonExistence(timeout: 2))
    }

    private func relaunch(_ row: XCUIElement) {
        app.terminate()
        app.launchEnvironment = [:]
        app.launch()
        XCTAssertTrue(row.waitForExistence(timeout: 20))
    }

    private func openSidebar() {
        if UIDevice.current.userInterfaceIdiom == .phone {
            app.navigationBars.buttons.firstMatch.tap()
        } else if !inbox.isHittable {
            app.buttons["tablet.toggleSidebar"].firstMatch.tap()
        }
        XCTAssertTrue(inbox.waitForExistence(timeout: 5))
    }

    private func check(_ prefix: String, ordered: Bool, name: String) {
        let first = sidebar.buttons[prefix + (ordered ? "C" : "B")].firstMatch
        let last = sidebar.buttons[prefix + (ordered ? "B" : "C")].firstMatch
        XCTAssertTrue(first.waitForExistence(timeout: 5))
        XCTAssertTrue(last.waitForExistence(timeout: 5))
        let condition = NSPredicate { _, _ in first.frame.midY < last.frame.midY }
        let result = XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: condition, object: nil)], timeout: 4)
        capture(name)
        XCTAssertEqual(result, .completed)
    }

    private func undo() {
        let menu = app.buttons["library.more"].firstMatch
        XCTAssertTrue(menu.wait(for: \.isEnabled, toEqual: true, timeout: 5))
        menu.tap()
        let button = app.buttons["Undo"].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 4))
        XCTAssertTrue(button.isEnabled)
        button.tap()
        XCTAssertTrue(menu.wait(for: \.isEnabled, toEqual: true, timeout: 5))
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
