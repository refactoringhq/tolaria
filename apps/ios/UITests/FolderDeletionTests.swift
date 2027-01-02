import XCTest

@MainActor
final class FolderDeletionTests: XCTestCase {
    private let app = XCUIApplication()
    private let delete = "Delete folder"
    private let warning = "Deleting this folder also removes its contents from the vault."
    private var phone: Bool { UIDevice.current.userInterfaceIdiom == .phone }
    private var folder: XCUIElement { app.buttons["sidebar.Field"].firstMatch }
    private var stop: XCUIElement { app.buttons["note.Field/Maps/Stop.md"].firstMatch }
    private var keep: XCUIElement { app.buttons["note.Field notes/Keep.md"].firstMatch }
    private var message: XCUIElement {
        app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", warning)).firstMatch
    }

    private func start() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_FOLDER_FIXTURE"] == "1")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(stop.waitForExistence(timeout: 18))
        XCTAssertTrue(keep.exists)
        if phone {
            let bar = app.navigationBars.firstMatch
            XCTAssertTrue(bar.buttons["library.more"].firstMatch.waitForExistence(timeout: 8))
            let back = bar.buttons.firstMatch
            XCTAssertTrue(back.wait(for: \.isHittable, toEqual: true, timeout: 5))
            back.tap()
        } else if !app.buttons["sidebar.Inbox"].firstMatch.isHittable {
            tap("tablet.toggleSidebar")
        }
        let sidebar = app.collectionViews.containing(NSPredicate(format: "identifier == 'sidebar.Inbox'")).firstMatch
        XCTAssertTrue(sidebar.waitForExistence(timeout: 6))
        for _ in 0..<3 where !folder.isHittable { sidebar.swipeUp(velocity: 650) }
        XCTAssertTrue(folder.isHittable)
    }

    private func confirmFromSidebar() {
        let source = folder.frame
        folder.press(forDuration: 0.8)
        tap(delete)
        XCTAssertTrue(message.waitForExistence(timeout: 6))
        for count in ["Notes 1", "Files 1", "Folders 2"] {
            XCTAssertTrue(message.label.contains(count), message.label)
        }
        capture("Confirm Field in the sidebar")
        XCTAssertFalse(app.staticTexts["1 selected"].exists)
        XCTAssertTrue(app.staticTexts["Field"].firstMatch.exists)
        if !phone {
            let confirm = app.buttons[delete].firstMatch.frame
            let detail = "Folder \(source), action \(confirm)"
            XCTContext.runActivity(named: detail) { _ in
                XCTAssertFalse(confirm.intersects(source), detail)
                XCTAssertLessThan(abs(confirm.midX - source.midX), 210, detail)
                XCTAssertLessThan(abs(confirm.midY - source.midY), 190, detail)
            }
        }
    }

    func testChangingTheParentPreviewsThePathWithoutMovingOnCancel() throws {
        try start()
        folder.press(forDuration: 0.8)
        tap("Rename folder")
        tap("folder.parent")
        let sibling = app.buttons["folder.parent.Field notes"].firstMatch
        XCTAssertTrue(sibling.waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["folder.parent.Field"].firstMatch.isEnabled)
        XCTAssertFalse(app.buttons["folder.parent.Field/Maps"].firstMatch.isEnabled)
        sibling.tap()
        let preview = app.staticTexts["folder.destination"].firstMatch
        XCTAssertTrue(preview.wait(for: \.label, toEqual: "Field notes/Field", timeout: 5))
        let save = app.buttons["file.confirmName"].firstMatch
        XCTAssertTrue(save.wait(for: \.isEnabled, toEqual: true, timeout: 8))
        XCTAssertTrue(app.descendants(matching: .any)["folder.linkedNotes"].firstMatch.exists)
        capture("Proposed folder destination")
        tap("Cancel")
        XCTAssertTrue(folder.waitForExistence(timeout: 4))
        XCTAssertFalse(app.buttons["sidebar.Field notes/Field"].firstMatch.exists)
    }

    func testCancelKeepsTheFolderAndSiblingAfterRelaunch() throws {
        try start()
        confirmFromSidebar()
        if phone {
            tap("Cancel")
        } else {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.91, dy: 0.22)).tap()
        }
        XCTAssertTrue(message.waitForNonExistence(timeout: 6))
        XCTAssertTrue(folder.isHittable)
        XCTAssertTrue(app.buttons["sidebar.Field notes"].firstMatch.exists)
        capture("Cancelled in sidebar")
        let rows = ["Field", "Maps", "Empty", "Field notes"].map { app.buttons["sidebar." + $0].firstMatch }
        for (prior, next) in zip(rows, rows.dropFirst()) {
            XCTAssertTrue(prior.exists && next.exists)
            XCTAssertLessThan(prior.frame.midY, next.frame.midY, "Keep descendants beside their parent")
        }
        relaunch(restored: true)
        capture("Unchanged after cancellation")
    }

    func testDeleteThenUndoAfterRelaunchRestoresTheWholeFolder() throws {
        try deleteAndRelaunch()
        undoAndVerify()
    }

    func testUndoRejectsAnOccupiedDestination() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_FOLDER_COLLISION"] == "1")
        try deleteAndRelaunch()
        let outside = app.buttons["note.Field/Outside.md"].firstMatch
        XCTAssertTrue(outside.waitForExistence(timeout: 10))
        tap("library.more")
        tap("Undo")
        XCTAssertTrue(app.alerts.firstMatch.waitForExistence(timeout: 8))
        capture("Occupied destination")
        let reason = "Files or folders have changed. Check for recent edits or a name conflict before trying again."
        XCTAssertTrue(app.alerts.firstMatch.staticTexts[reason].exists)
        tap("Done")
        XCTAssertTrue(outside.exists)
        XCTAssertFalse(stop.exists)
        capture("Other folder retained")
        // The fixture owner moves only the incoming directory aside, preserving its contents.
        relaunch(restored: false)
        let moved = app.buttons["note.Elsewhere/Outside.md"].firstMatch
        XCTAssertTrue(moved.waitForExistence(timeout: 7))
        XCTAssertFalse(outside.exists)
        capture("Destination free for retry")
        undoAndVerify()
    }

    func testDeleteFromCommandsLeavesTheRemovedScopeAndRestoresAfterRestart() throws {
        try start()
        folder.tap()
        XCTAssertTrue(stop.waitForExistence(timeout: 8))
        XCTAssertTrue(keep.waitForNonExistence(timeout: 6))
        app.typeKey("k", modifierFlags: .command)
        let search = app.searchFields.firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 6))
        search.tap()
        search.typeText("Delete Folder")
        let match = NSPredicate(format: "label CONTAINS %@ AND selected == true", "Delete Folder")
        XCTAssertTrue(app.buttons.matching(match).firstMatch.waitForExistence(timeout: 5))
        search.typeText("\n")
        XCTAssertTrue(message.waitForExistence(timeout: 6))
        capture("Confirm Field from commands")
        XCTAssertTrue(app.staticTexts["Field"].firstMatch.exists)
        tap(delete)
        XCTAssertTrue(keep.waitForExistence(timeout: 10))
        XCTAssertTrue(stop.waitForNonExistence(timeout: 6))
        capture("All Notes after deleting the current folder")
        relaunch(restored: false)
        undoAndVerify()
    }

    private func deleteAndRelaunch() throws {
        try start()
        confirmFromSidebar()
        tap(delete)
        XCTAssertTrue(message.waitForNonExistence(timeout: 6))
        XCTAssertTrue(folder.waitForNonExistence(timeout: 8))
        XCTAssertTrue(app.buttons["sidebar.Field notes"].firstMatch.exists)
        capture("Only the sibling remains")
        relaunch(restored: false)
        capture("Deleted after relaunch")
    }

    private func undoAndVerify() {
        tap("library.more")
        tap("Undo")
        XCTAssertTrue(stop.waitForExistence(timeout: 8))
        XCTAssertTrue(keep.exists)
        capture("Field restored alongside sibling")
        relaunch(restored: true)
        capture("Restored after relaunch")
        stop.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        XCTAssertTrue((editor.value as? String)?.contains("![Lake](../lake.png)") == true)
        capture("Reopened restored Stop")
    }

    private func relaunch(restored: Bool) {
        app.terminate()
        app.launch()
        XCTAssertTrue(keep.waitForExistence(timeout: 16))
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 7))
        XCTAssertTrue(app.buttons["note.Guide.md"].firstMatch.exists)
        XCTAssertEqual(stop.exists, restored)
    }

    private func tap(_ id: String) {
        let controls = app.buttons.matching(NSPredicate(format: "identifier == %@ OR label == %@", id, id))
        XCTAssertTrue(controls.firstMatch.waitForExistence(timeout: 7), id)
        guard let item = controls.allElementsBoundByIndex.first(where: { $0.isHittable }) else {
            return XCTFail("Unavailable action \(id)")
        }
        item.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
