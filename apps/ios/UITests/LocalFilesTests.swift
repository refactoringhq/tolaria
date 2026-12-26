import XCTest

/// Opt in with an isolated simulator folder supplied by the test runner.
/// Never confirm a system picker until its local provider and exact folder match.
@MainActor
final class LocalFilesTests: XCTestCase {
    let app = XCUIApplication()
    private var folderName = ""
    private var bar: XCUIElement {
        app.navigationBars["FullDocumentManagerViewControllerNavigationBar"].firstMatch
    }
    private var row: XCUIElement { app.buttons["note.Aster.md"].firstMatch }

    override func setUpWithError() throws {
        continueAfterFailure = false
        let environment = ProcessInfo.processInfo.environment
        folderName = environment["TOLARIA_FOLDER_FIXTURE"] ?? ""
        try XCTSkipUnless(folderName.range(of: #"^QAImport[A-F0-9]{4,12}\z"#, options: .regularExpression) != nil,
                          "Requires a disposable Files fixture")
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(app.buttons["library.search"].firstMatch.waitForExistence(timeout: 25))
    }

    func testUnreadableNoteReturnsToTheSameVault() throws {
        let original = try switcher().label
        try openFolder()
        let message = "Could not read the selected folder. "
            + "Check its access and download status in Files, then try again."
        let alert = app.alerts.staticTexts[message].firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 45))
        capture("Unreadable folder")
        app.alerts.buttons["Done"].firstMatch.tap()
        XCTAssertTrue(app.buttons["Open local folder"].firstMatch.waitForExistence(timeout: 6))
        tap("Done")
        XCTAssertTrue(app.buttons["library.search"].firstMatch.waitForExistence(timeout: 8))
        XCTAssertEqual(try switcher().label, original)
        XCTAssertFalse(row.exists)
        capture("Original vault retained")
    }

    func testLinkedFolderReopensAndSyncsAnEdit() throws {
        try openFolder()
        XCTAssertTrue(row.waitForExistence(timeout: 60))
        XCTAssertTrue(try switcher().label.contains(folderName))
        capture("Linked folder opened")
        app.terminate()
        app.launch()
        XCTAssertTrue(row.waitForExistence(timeout: 25))
        XCTAssertTrue(try switcher().label.contains(folderName))
        row.tap()
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 8))
        XCTAssertTrue((editor.value as? String)?.contains("Coastal meadow.") == true)
        capture("Linked note after relaunch")
        editor.tap()
        editor.typeKey(.downArrow, modifierFlags: .command)
        editor.typeText("\nBlue sky.")
        let edited = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(edited.hasPrefix("# Aster\n\nCoastal meadow."))
        XCTAssertTrue(edited.contains("Blue sky."))
        capture("Edit in the app copy")
        tap("note.done")
        if UIDevice.current.userInterfaceIdiom == .phone { app.navigationBars.buttons.firstMatch.tap() }
        tap("sync.status")
        tap("Sync now")
        XCTAssertTrue(app.staticTexts["Saved to folder"].firstMatch.waitForExistence(timeout: 60))
        capture("Saved to folder")
        tap("Done")
        XCTAssertTrue(row.waitForExistence(timeout: 8))
    }

    private func switcher() throws -> XCUIElement {
        let query = app.navigationBars.descendants(matching: .any).matching(identifier: "vault.switcher")
        // A newly indexed row can appear before the iPad sheet finishes closing.
        let visible = NSPredicate { _, _ in query.allElementsBoundByIndex.contains { $0.isHittable } }
        let ready = XCTNSPredicateExpectation(predicate: visible, object: nil)
        wait(for: [ready], timeout: 10)
        return try XCTUnwrap(query.allElementsBoundByIndex.first { $0.isHittable })
    }

    private func openFolder() throws {
        try switcher().tap()
        tap("Manage vaults")
        tap("Open local folder")
        XCTAssertTrue(bar.waitForExistence(timeout: 10))
        capture("Files location")
        let root = "DOC.browsingRoot Source: com.apple.FileProvider.LocalStorage, Title: " + folderName
        let selected = app.otherElements[root].firstMatch
        if !selected.waitForExistence(timeout: 2) {
            try navigateToFixture()
            XCTAssertTrue(selected.waitForExistence(timeout: 8))
        }
        let title = bar.buttons[folderName + ", Actions Menu"].firstMatch
        XCTAssertTrue(title.waitForExistence(timeout: 8))
        capture("Confirmed disposable folder")
        let confirm = bar.buttons["Open"].firstMatch
        XCTAssertTrue(confirm.isHittable && confirm.isEnabled)
        confirm.tap()
    }

    private func navigateToFixture() throws {
        let files = app.collectionViews["File View"]
        let folder = files.cells[folderName + ", Folder"].firstMatch
        // Files often reopens inside the last folder. Return to its parent
        // before looking for a sibling fixture on the same local provider.
        if UIDevice.current.userInterfaceIdiom == .phone {
            let backButton = NSPredicate(format: "label IN %@", ["Browse", "Tolaria", "Back"])
            if let parent = bar.buttons.matching(backButton).allElementsBoundByIndex.first(where: { $0.isHittable }) {
                parent.tap()
                capture("Parent in Files")
            }
        }
        if !folder.waitForExistence(timeout: 2) {
            let location = UIDevice.current.userInterfaceIdiom == .pad ? "On My iPad" : "On My iPhone"
            let match = NSPredicate(format: "label == %@", location)
            let options = app.descendants(matching: .any).matching(match)
            XCTAssertTrue(options.firstMatch.waitForExistence(timeout: 6))
            let local = try XCTUnwrap(options.allElementsBoundByIndex.first { $0.isHittable })
            local.tap()
            let tolaria = files.cells["Tolaria, Container"].firstMatch
            XCTAssertTrue(tolaria.waitForExistence(timeout: 8))
            tolaria.tap()
        }
        XCTAssertTrue(folder.waitForExistence(timeout: 8))
        folder.tap()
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
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }
}
