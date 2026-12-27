import XCTest

@MainActor
final class IndependentBatchTests: XCTestCase {
    let app = XCUIApplication()

    func testBulkOrganizeFinishesWhileUnrelatedSwipeIsStillWaiting() throws {
        try finishPair(deleting: false)
    }

    func testConfirmedDeletionFinishesWhileUnrelatedSwipeIsStillWaiting() throws {
        try finishPair(deleting: true)
    }

    private func finishPair(deleting: Bool) throws {
        continueAfterFailure = false
        guard let tag = ProcessInfo.processInfo.environment["TOLARIA_BULK_FIXTURE"] else {
            throw XCTSkip("Requires three disposable Inbox notes")
        }
        let prefix = "QA Bulk \(tag) "
        let slow = app.buttons["note." + prefix + "A.md"].firstMatch
        let first = app.buttons["note." + prefix + "B.md"].firstMatch
        let last = app.buttons["note." + prefix + "C.md"].firstMatch
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_DELAYED_FLAG_FAILURE_PATH"] = prefix + "A.md"
        app.launch()
        XCTAssertTrue(slow.waitForExistence(timeout: 20))
        capture("Three notes before organizing")
        slow.swipeLeft(velocity: .fast)
        let single = app.buttons["Mark as Organized"].firstMatch
        if single.exists && single.isHittable { single.tap() }
        XCTAssertTrue(slow.waitForNonExistence(timeout: 2))
        applyPair(first, other: prefix + "C", deleting: deleting)
        let undo = app.buttons["workspace.undo"].firstMatch
        XCTAssertTrue(undo.waitForExistence(timeout: 3))
        XCTAssertFalse(undo.isEnabled)
        XCTAssertFalse(app.alerts.firstMatch.exists)
        capture("Batch saved while the original swipe is pending")
        let done = app.alerts.buttons["Done"].firstMatch
        XCTAssertTrue(done.waitForExistence(timeout: 12))
        XCTAssertTrue(slow.exists)
        XCTAssertFalse(first.exists || last.exists)
        capture("Only the delayed note returned")
        done.tap()
        app.terminate()
        app.launch()
        XCTAssertTrue(slow.waitForExistence(timeout: 20))
        XCTAssertFalse(first.exists || last.exists)
        capture("Both changes survived restart")
        app.buttons["library.more"].firstMatch.tap()
        app.buttons["Undo"].firstMatch.tap()
        XCTAssertTrue(first.waitForExistence(timeout: 6))
        XCTAssertTrue(last.exists && slow.exists)
        capture("One Undo restored the pair")
        app.terminate()
        app.launch()
        XCTAssertTrue(first.waitForExistence(timeout: 20))
        XCTAssertTrue(last.exists && slow.exists)
        capture("Original notes after restarting")
    }

    func testDismissingARefreshFailureShowsTheCommittedBatchWithoutReplayingIt() throws {
        try acknowledgePair(deleting: false)
    }

    func testDismissingARefreshFailureAfterConfirmedDeletionKeepsOneUndo() throws {
        try acknowledgePair(deleting: true)
    }

    private func acknowledgePair(deleting: Bool) throws {
        continueAfterFailure = false
        guard let tag = ProcessInfo.processInfo.environment["TOLARIA_BULK_FIXTURE"] else {
            throw XCTSkip("Requires three disposable Inbox notes")
        }
        let prefix = "QA Bulk \(tag) "
        let other = app.buttons["note." + prefix + "A.md"].firstMatch
        let first = app.buttons["note." + prefix + "B.md"].firstMatch
        let last = app.buttons["note." + prefix + "C.md"].firstMatch
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_FAIL_FIRST_LIST_REFRESH"] = "1"
        app.launch()
        XCTAssertTrue(first.waitForExistence(timeout: 20))
        applyPair(first, other: prefix + "C", deleting: deleting)
        let done = app.alerts.buttons["Done"].firstMatch
        XCTAssertTrue(done.waitForExistence(timeout: 7))
        capture("Refresh interrupted after publication")
        done.tap()
        let closed = app.buttons["library.compose"].firstMatch.waitForExistence(timeout: 5)
        capture("After acknowledging the committed batch")
        XCTAssertTrue(closed)
        XCTAssertTrue(other.exists)
        XCTAssertFalse(first.exists || last.exists)
        app.buttons["library.more"].firstMatch.tap()
        app.buttons["Undo"].firstMatch.tap()
        XCTAssertTrue(first.waitForExistence(timeout: 6))
        XCTAssertTrue(last.exists && other.exists)
        app.terminate()
        app.launch()
        XCTAssertTrue(first.waitForExistence(timeout: 20))
        XCTAssertTrue(last.exists && other.exists)
        capture("Single Undo after dismissal and restart")
    }

    private func applyPair(_ first: XCUIElement, other: String, deleting: Bool) {
        first.press(forDuration: 0.9)
        let name = deleting ? "Permanently delete selected notes" : "Organize selected notes"
        let action = app.buttons[name].firstMatch
        let visible = action.waitForExistence(timeout: 2)
        capture("First note selected")
        XCTAssertTrue(visible)
        let match = NSPredicate(format: "label CONTAINS %@", other)
        app.collectionViews.descendants(matching: .any).matching(match).firstMatch.tap()
        XCTAssertTrue(app.staticTexts["2 selected"].firstMatch.exists)
        XCTAssertTrue(action.isEnabled)
        action.tap()
        if deleting {
            let options = app.buttons.matching(NSPredicate(format: "label == %@", name))
            guard let confirm = options.allElementsBoundByIndex.last(where: { $0.isHittable }) else {
                return XCTFail("Missing deletion confirmation")
            }
            capture("Confirm deletion of the pair")
            confirm.tap()
        }
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
