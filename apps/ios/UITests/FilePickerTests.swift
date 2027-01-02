import XCTest

@MainActor
final class FilePickerTests: XCTestCase {
    let app = XCUIApplication()

    func testCancellingTwoFolderSelectionsKeepsTheSameVaultAndEditorAvailable() throws {
        launch()
        app.showVaultSidebar()
        let switcher = app.navigationBars.descendants(matching: .any).matching(identifier: "vault.switcher")
        let current = try XCTUnwrap(switcher.allElementsBoundByIndex.first { $0.isHittable })
        current.tap()
        tap("Manage vaults")
        let initial = try selectedVault()
        for _ in 0..<2 {
            tap("Open local folder")
            try cancelPicker(folder: true)
            XCTAssertFalse(app.alerts.firstMatch.exists)
            XCTAssertEqual(try selectedVault(), initial)
        }
        capture("Same vault selected")
        tap("Done")
        XCTAssertTrue(switcher.firstMatch.waitForExistence(timeout: 6))
        app.showInboxFromSidebar()
        XCTAssertTrue(app.buttons["library.compose"].firstMatch.isHittable)
        capture("Original vault")
    }

    func testAttachmentPickerCanBeCancelledWithoutChangingTheNote() throws {
        launch()
        tap("library.compose")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        editor.typeText("Packing slip\nAlready here")
        let before = try XCTUnwrap(editor.value as? String)
        capture("Before choosing an attachment")
        if UIDevice.current.userInterfaceIdiom == .pad { tap("Text formatting") }
        tap("Insert")
        tap("Insert attachment")
        let cancel = app.buttons.matching(NSPredicate(format: "label IN %@", ["Cancel", "Annulla"]))
        if !cancel.firstMatch.waitForExistence(timeout: 2) { tap("Insert attachment") }
        try cancelPicker()
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        XCTAssertEqual(editor.value as? String, before)
        XCTAssertFalse(app.alerts.firstMatch.exists)
        capture("Back to my note")
    }

    private func selectedVault() throws -> String {
        let open = app.buttons["Open local folder"].firstMatch
        XCTAssertTrue(open.waitForExistence(timeout: 6))
        let buttons = app.cells.buttons.matching(NSPredicate(format: "selected == true"))
        let visible = buttons.allElementsBoundByIndex.first { $0.isHittable && !$0.identifier.hasPrefix("sidebar.") }
        return try XCTUnwrap(visible).label
    }

    private func launch() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(app.buttons["library.compose"].firstMatch.waitForExistence(timeout: 16))
    }

    private func cancelPicker(folder: Bool = false) throws {
        let options = app.buttons.matching(NSPredicate(format: "label IN %@", ["Cancel", "Annulla"]))
        let open = app.buttons.matching(NSPredicate(format: "label IN %@", ["Open", "Apri"])).firstMatch
        let control = folder ? open : options.firstMatch
        XCTAssertTrue(control.waitForExistence(timeout: 7))
        capture("System Files picker")
        if let cancel = options.allElementsBoundByIndex.first(where: { $0.isHittable }) {
            cancel.tap()
        } else {
            // Folder mode replaces Cancel with a back button. Pull down the sheet by its top edge.
            let origin = open.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: -80, dy: 3))
            origin.press(forDuration: 0.1, thenDragTo: origin.withOffset(CGVector(dx: 0, dy: 480)))
        }
        XCTAssertTrue(control.waitForNonExistence(timeout: 6))
    }

    private func tap(_ id: String) {
        let matches = app.buttons.matching(NSPredicate(format: "identifier == %@ OR label == %@", id, id))
        XCTAssertTrue(matches.firstMatch.waitForExistence(timeout: 10), id)
        guard let item = matches.allElementsBoundByIndex.first(where: { $0.isHittable }) else {
            return XCTFail("No visible button for \(id)")
        }
        item.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
