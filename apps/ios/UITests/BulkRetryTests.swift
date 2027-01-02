import XCTest

@MainActor
final class BulkRetryTests: XCTestCase {
    let app = XCUIApplication()

    private let remove = "Permanently delete selected notes"

    func testRetryOrganizesTheOriginalPairAndUndoRestoresBoth() throws {
        try retryPair(deleting: false)
    }

    func testRetryUsesTheConfirmedDeletionAndUndoRestoresBoth() throws {
        try retryPair(deleting: true)
    }

    func testRetryAfterTheSaveOnlyRefreshesTheList() throws {
        try retryPair(deleting: false, afterCommit: true)
    }

    private func retryPair(deleting: Bool, afterCommit: Bool = false) throws {
        continueAfterFailure = false
        guard let fixture = ProcessInfo.processInfo.environment["TOLARIA_BULK_FIXTURE"] else {
            throw XCTSkip("Requires the disposable Harbor pair")
        }
        let prefix = "QA Bulk \(fixture) "
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        let injection = afterCommit ? "TOLARIA_FAIL_FIRST_LIST_REFRESH" : "TOLARIA_FAIL_FIRST_FLAG_WRITE"
        app.launchEnvironment[injection] = "1"
        app.launch()
        let first = row(prefix + "A")
        let second = row(prefix + "B")
        let other = row("Field")
        XCTAssertTrue(first.waitForExistence(timeout: 20))
        XCTAssertTrue(second.exists && other.exists)
        selectPair(first, title: prefix + "B")
        retryAction(deleting: deleting, afterCommit: afterCommit)
        let undo = app.buttons["workspace.undo"].firstMatch
        XCTAssertTrue(undo.waitForExistence(timeout: 6))
        XCTAssertTrue(other.waitForExistence(timeout: 2))
        XCTAssertFalse(first.exists || second.exists)
        capture(deleting ? "Retry deleted both notes" : "Retry organized both notes")
        undo.tap()
        XCTAssertTrue(first.waitForExistence(timeout: 7))
        XCTAssertTrue(second.exists && other.exists)
        XCTAssertTrue(undo.waitForNonExistence(timeout: 4))
        app.terminate()
        app.launchEnvironment.removeValue(forKey: injection)
        app.launch()
        XCTAssertTrue(first.waitForExistence(timeout: 20))
        XCTAssertTrue(second.exists && other.exists)
        capture("After Undo and a fresh launch")
    }

    private func retryAction(deleting: Bool, afterCommit: Bool) {
        if deleting {
            tap(remove)
            tap(remove)
        } else {
            tap("Organize selected notes")
        }
        let retry = app.alerts.buttons["Retry"].firstMatch
        let offered = retry.waitForExistence(timeout: 6)
        capture(afterCommit ? "Refresh failed after saving" : "Write failed with both notes still selected")
        XCTAssertTrue(offered)
        XCTAssertFalse(app.buttons["workspace.undo"].firstMatch.exists)
        retry.tap()
    }

    private func row(_ title: String) -> XCUIElement {
        app.buttons["note." + title + ".md"].firstMatch
    }

    private func selectPair(_ first: XCUIElement, title: String) {
        let organize = app.buttons["Organize selected notes"].firstMatch
        first.selectFromPreview(in: app)
        XCTAssertTrue(organize.waitForExistence(timeout: 6))
        let match = NSPredicate(format: "label CONTAINS %@", title)
        let second = app.collectionViews.descendants(matching: .any).matching(match).firstMatch
        XCTAssertTrue(second.waitForExistence(timeout: 6))
        second.tap()
        XCTAssertTrue(app.staticTexts["2 selected"].firstMatch.waitForExistence(timeout: 6))
        capture("The original pair")
    }

    private func tap(_ name: String) {
        let options = app.buttons.matching(NSPredicate(format: "label == %@", name))
        XCTAssertTrue(options.firstMatch.waitForExistence(timeout: 5))
        guard let button = options.allElementsBoundByIndex.last(where: { $0.isHittable }) else {
            return XCTFail("No visible button for " + name)
        }
        button.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
