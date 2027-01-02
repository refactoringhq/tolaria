import XCTest

@MainActor
final class BatchArchiveTests: XCTestCase {
    let app = XCUIApplication()
    private var prefix = ""

    func testArchiveRestoreAndTwoUndosAcrossRestarts() throws {
        continueAfterFailure = false
        guard let tag = ProcessInfo.processInfo.environment["TOLARIA_BULK_FIXTURE"] else {
            throw XCTSkip("Requires three disposable Inbox notes")
        }
        prefix = "QA Bulk \(tag) "
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        expectPair(inInbox: true)
        capture("Original Inbox")
        apply("Archive selected notes")
        expectPair(inInbox: false)
        capture("Two notes archived")
        restart()
        expectPair(inInbox: false)
        showArchive()
        capture("Archive after restart")
        apply("Unarchive selected notes")
        XCTAssertTrue(row("B").waitForNonExistence(timeout: 6))
        XCTAssertFalse(row("C").exists)
        capture("Pair removed from Archive")
        restart()
        expectPair(inInbox: true)
        capture("Both notes restored after restart")
        undo()
        expectPair(inInbox: false)
        capture("Undo restored the archived state")
        undo()
        expectPair(inInbox: true)
        restart()
        expectPair(inInbox: true)
        capture("Original Inbox after both undos")
    }

    private func restart() {
        app.terminate()
        app.launch()
    }

    private func row(_ letter: String) -> XCUIElement {
        app.buttons["note." + prefix + letter + ".md"].firstMatch
    }

    private func expectPair(inInbox present: Bool) {
        XCTAssertTrue(row("A").waitForExistence(timeout: 20))
        XCTAssertTrue(row("B").wait(for: \.exists, toEqual: present, timeout: 6))
        XCTAssertEqual(row("C").exists, present)
    }

    private func showArchive() {
        let item = app.buttons["sidebar.Archive"].firstMatch
        if UIDevice.current.userInterfaceIdiom == .phone {
            app.navigationBars.buttons.firstMatch.tap()
        } else if !item.isHittable {
            app.buttons["tablet.toggleSidebar"].firstMatch.tap()
        }
        XCTAssertTrue(item.waitForExistence(timeout: 5))
        item.tap()
        XCTAssertTrue(row("B").waitForExistence(timeout: 6))
        XCTAssertTrue(row("C").exists)
        XCTAssertFalse(row("A").exists)
    }

    private func apply(_ label: String) {
        row("B").selectFromPreview(in: app)
        let action = app.buttons[label].firstMatch
        XCTAssertTrue(action.waitForExistence(timeout: 6))
        let match = NSPredicate(format: "label CONTAINS %@", prefix + "C")
        app.collectionViews.descendants(matching: .any).matching(match).firstMatch.tap()
        XCTAssertTrue(app.staticTexts["2 selected"].firstMatch.waitForExistence(timeout: 4))
        capture(label)
        action.tap()
        XCTAssertTrue(app.buttons["workspace.undo"].firstMatch.waitForExistence(timeout: 7))
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 5))
    }

    private func undo() {
        app.buttons["library.more"].firstMatch.tap()
        let command = app.buttons["Undo"].firstMatch
        XCTAssertTrue(command.waitForExistence(timeout: 5))
        XCTAssertTrue(command.isEnabled)
        command.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
