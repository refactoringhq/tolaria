import XCTest

@MainActor
final class AutoNameTests: XCTestCase {
    let app = XCUIApplication()
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var filename: XCUIElement { app.buttons["editor-filename-action"].firstMatch }
    private var done: XCUIElement { app.buttons["note.done"].firstMatch }

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 20))
    }

    func testFirstTitleRenamesOnceAndPreservesTyping() {
        let suffix = UUID().uuidString.prefix(6).lowercased()
        let title = "Alder Bay " + suffix
        let expected = "alder-bay-" + suffix + ".md"
        let initial = start()
        editor.typeText("Alder")
        editor.typeText(" Bay " + suffix)
        capture("Title entered")
        XCTAssertTrue(filename.wait(for: \.label, toEqual: expected, timeout: 10), filename.label)
        XCTAssertTrue(done.isHittable)
        XCTAssertTrue(app.buttons["note.undo"].firstMatch.isEnabled)
        editor.typeText(" revised\nHarbor walk")
        let updated = title + " revised\nHarbor walk"
        XCTAssertTrue((editor.value as? String)?.contains(updated) == true)
        capture("Continue typing after rename")
        assertStable(expected)
        done.tap()
        app.terminate()
        app.launch()
        let row = app.buttons["note." + expected].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 18))
        XCTAssertFalse(app.buttons["note." + initial].firstMatch.exists)
        row.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        XCTAssertTrue((editor.value as? String)?.contains(updated) == true)
        app.buttons["note.properties"].firstMatch.tap()
        XCTAssertTrue(app.descendants(matching: .any)["inspector.filename"].firstMatch.waitForExistence(timeout: 6))
        capture("Filename in Properties")
    }

    func testUndoRestoresTheGeneratedFilenameAfterRelaunch() {
        let suffix = UUID().uuidString.prefix(6).lowercased()
        let title = "Wetlands " + suffix
        let expected = "wetlands-" + suffix + ".md"
        let initial = start()
        editor.typeText(title)
        done.tap()
        XCTAssertTrue(filename.wait(for: \.label, toEqual: expected, timeout: 10))
        let undo = app.buttons["workspace.undo"].firstMatch
        XCTAssertTrue(undo.wait(for: \.isHittable, toEqual: true, timeout: 4))
        capture("Automatic rename offers Undo")
        undo.tap()
        XCTAssertTrue(filename.wait(for: \.label, toEqual: initial, timeout: 10))
        assertStable(initial)
        relaunch()
        let row = app.buttons["note." + initial].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["note." + expected].firstMatch.exists)
        row.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        XCTAssertTrue((editor.value as? String)?.contains(title) == true)
        capture("Undo restored the original name")
    }

    func testOptOutSurvivesRelaunch() {
        setAutomaticNaming(false)
        relaunch()
        let initial = start()
        editor.typeText("Still unnamed\nLeave the file alone")
        assertStable(initial)
        done.tap()
        relaunch()
        XCTAssertTrue(app.buttons["note." + initial].firstMatch.waitForExistence(timeout: 8))
        setAutomaticNaming(true)
    }

    private func setAutomaticNaming(_ enabled: Bool) {
        app.showVaultSidebar()
        app.buttons["sidebar.settings"].firstMatch.tap()
        let toggle = app.switches["settings.autoRename"].firstMatch
        XCTAssertTrue(toggle.wait(for: \.isHittable, toEqual: true, timeout: 7))
        XCTAssertEqual(toggle.value as? String, enabled ? "0" : "1")
        toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
        let expected = NSPredicate(format: "value == %@ AND enabled == YES", enabled ? "1" : "0")
        let updated = XCTNSPredicateExpectation(predicate: expected, object: toggle)
        XCTAssertEqual(XCTWaiter.wait(for: [updated], timeout: 5), .completed)
        capture(enabled ? "Automatic naming on" : "Automatic naming off")
    }

    private func relaunch() {
        app.terminate()
        app.launch()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 20))
    }

    func testTypingDuringTheMoveSurvivesRelaunch() {
        verifyTypingThroughMove()
    }

    func testInterruptedMoveRecoversBeforeSavingTheDraft() {
        app.launchEnvironment["TOLARIA_INTERRUPT_AUTO_NAME"] = "1"
        verifyTypingThroughMove()
    }

    private func verifyTypingThroughMove() {
        app.launchEnvironment["TOLARIA_DELAY_AUTO_NAME"] = "1"
        relaunch()
        let suffix = UUID().uuidString.prefix(6).lowercased()
        let expected = "dunes-" + suffix + ".md"
        let initial = start()
        editor.typeText("Dunes " + suffix + "\n")
        XCTAssertTrue(filename.wait(for: \.isEnabled, toEqual: false, timeout: 8))
        editor.typeText("During move")
        XCTAssertEqual(filename.label, initial)
        XCTAssertTrue(done.isHittable)
        capture("Typing during the move")
        XCTAssertTrue(filename.wait(for: \.label, toEqual: expected, timeout: 12))
        editor.typeText(" and after")
        XCTAssertTrue(filename.wait(for: \.isEnabled, toEqual: true, timeout: 10))
        done.tap()
        relaunch()
        let row = app.buttons["note." + expected].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 12))
        XCTAssertFalse(app.buttons["note." + initial].firstMatch.exists)
        row.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        XCTAssertTrue((editor.value as? String)?.contains("During move and after") == true)
        capture("Saved through a delayed move")
    }

    func testChangingTheTitleWhileQueuedDropsTheOldName() {
        app.launchEnvironment["TOLARIA_DELAY_AUTO_NAME"] = "1"
        relaunch()
        let suffix = UUID().uuidString.prefix(6).lowercased()
        let initial = start()
        editor.typeText("Coast " + suffix)
        XCTAssertTrue(filename.wait(for: \.isEnabled, toEqual: false, timeout: 8))
        editor.typeText(" revised")
        XCTAssertEqual(filename.label, initial)
        let expected = "coast-" + suffix + "-revised.md"
        XCTAssertTrue(filename.wait(for: \.label, toEqual: expected, timeout: 16), filename.label)
        XCTAssertTrue(done.isHittable)
    }

    private func start() -> String {
        app.buttons["library.compose"].firstMatch.tap()
        XCTAssertTrue(done.wait(for: \.isHittable, toEqual: true, timeout: 7))
        let initial = filename.label
        XCTAssertTrue(initial.hasPrefix("untitled-note-"), initial)
        return initial
    }

    private func assertStable(_ name: String) {
        let changed = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label != %@", name), object: filename)
        changed.isInverted = true
        XCTAssertEqual(XCTWaiter.wait(for: [changed], timeout: 4), .completed)
        XCTAssertEqual(filename.label, name)
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
