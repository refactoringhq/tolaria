import XCTest

@MainActor
final class SelectionMoveFlowTests: XCTestCase {
    private let app = XCUIApplication()
    private let move = "selection.move"
    private let destination = "selection.move.destination."

    func testCancellingPreservesSelection() {
        start()
        tap("library.more")
        tap("library.edit")
        XCTAssertFalse(button(move).exists)
        tap("selection.all")
        let count = app.staticTexts.matching(NSPredicate(format: "label ENDSWITH ' selected'")).firstMatch
        XCTAssertTrue(count.waitForExistence(timeout: 4))
        let selected = count.label
        tap(move)
        XCTAssertTrue(button(destination).waitForExistence(timeout: 5))
        capture("Move to folder")
        tap("selection.cancelMove")
        XCTAssertTrue(app.staticTexts[selected].firstMatch.waitForExistence(timeout: 5))
        tap("selection.all")
        XCTAssertTrue(button(move).waitForNonExistence(timeout: 4))
        tap("Done")
    }

    func testCancelAndMoveAllNotesWithOneUndo() throws {
        try startPair()
        tap(move)
        let root = button(destination)
        XCTAssertTrue(root.waitForExistence(timeout: 5))
        XCTAssertFalse(root.isEnabled)
        let conflict = button(destination + "Full")
        XCTAssertTrue(conflict.exists)
        XCTAssertFalse(conflict.isEnabled)
        capture("Current and occupied folders unavailable")
        tap("selection.cancelMove")
        XCTAssertTrue(app.staticTexts["2 selected"].firstMatch.waitForExistence(timeout: 5))
        tap(move)
        tap(destination + "Trip")
        verifyOneUndo()
    }

    func testFailedMoveCanBeDismissedWithoutLosingSelection() throws {
        app.launchEnvironment["TOLARIA_FAIL_FIRST_FLAG_WRITE"] = "1"
        try startPair()
        tap(move)
        tap(destination + "Trip")
        let done = app.alerts.buttons["Done"].firstMatch
        XCTAssertTrue(done.waitForExistence(timeout: 6))
        done.tap()
        XCTAssertTrue(app.staticTexts["2 selected"].firstMatch.waitForExistence(timeout: 5))
        tap(move)
        tap(destination + "Trip")
        verifyOneUndo()
    }

    func testRetryAfterPublishingOnlyRefreshesMovedNotes() throws {
        app.launchEnvironment["TOLARIA_FAIL_FIRST_LIST_REFRESH"] = "1"
        try startPair()
        tap(move)
        tap(destination + "Trip")
        let retry = app.alerts.buttons["Retry"].firstMatch
        XCTAssertTrue(retry.waitForExistence(timeout: 6))
        retry.tap()
        verifyOneUndo()
    }

    private func start() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_WELCOME_TOUR"] = "0"
        app.launch()
    }

    private func startPair() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_SELECTION_MOVE_FIXTURE"] == "1",
                          "Requires Apple.md and Berry.md in Inbox, Full/Apple.md and Trip/Keep.md filed")
        start()
        expectPair(in: "")
        tap("library.more")
        tap("library.edit")
        tap("selection.all")
        XCTAssertTrue(app.staticTexts["2 selected"].firstMatch.waitForExistence(timeout: 5))
        capture("Two selected notes")
    }

    private func verifyOneUndo() {
        expectPair(in: "Trip/")
        XCTAssertFalse(button("note.Apple.md").exists)
        XCTAssertFalse(button("note.Berry.md").exists)
        capture("Both notes in Trip")
        tap("library.more")
        tap("Undo")
        expectPair(in: "")
        XCTAssertFalse(button("note.Trip/Apple.md").exists)
        XCTAssertFalse(button("note.Trip/Berry.md").exists)
    }

    private func expectPair(in folder: String) {
        for file in ["Apple.md", "Berry.md"] {
            XCTAssertTrue(button("note." + folder + file).waitForExistence(timeout: 15))
        }
    }

    private func button(_ id: String) -> XCUIElement { app.buttons[id].firstMatch }

    private func tap(_ id: String) {
        let action = button(id)
        XCTAssertTrue(action.wait(for: \.isHittable, toEqual: true, timeout: 15), id)
        action.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
