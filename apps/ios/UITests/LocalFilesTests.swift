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
        XCTAssertEqual(try switcher().label, original)
        app.showInboxFromSidebar()
        XCTAssertFalse(row.exists)
        capture("Original vault retained")
    }

    func testPrepareLinkedFolderForAccessRecovery() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_SYNC_ACCESS"] == "1")
        try openFolder()
        XCTAssertTrue(row.waitForExistence(timeout: 60))
        XCTAssertTrue(try switcher().label.contains(folderName))
        capture("Registered folder")
    }

    func testSelectingTheSameFolderTwiceKeepsOneVault() throws {
        try openFolder()
        XCTAssertTrue(row.waitForExistence(timeout: 45))
        try openFolder()
        XCTAssertTrue(app.buttons["Open local folder"].firstMatch.waitForNonExistence(timeout: 45))
        app.terminate()
        app.launch()
        XCTAssertTrue(row.waitForExistence(timeout: 25))
        let active = try switcher()
        XCTAssertTrue(active.label.contains(folderName))
        active.tap()
        tap("Manage vaults")
        let name = NSPredicate(format: "label BEGINSWITH %@", folderName)
        let matches = app.collectionViews.buttons.matching(name)
        XCTAssertTrue(matches.firstMatch.waitForExistence(timeout: 8))
        capture("Vaults after reopening the folder")
        XCTAssertEqual(matches.count, 1)
        XCTAssertTrue(matches.firstMatch.isSelected)
    }

    func testRenewAccessToTheSameFolderFromSync() throws {
        try openFolder()
        XCTAssertTrue(row.waitForExistence(timeout: 60))
        XCTAssertTrue(try switcher().label.contains(folderName))
        app.showSidebarSync().tap()
        let reconnect = app.buttons["sync.reconnectFolder"].firstMatch
        XCTAssertTrue(reconnect.waitForExistence(timeout: 10))
        if !reconnect.isHittable { app.swipeUp() }
        capture("Reconnect the original folder")
        tap("sync.reconnectFolder")
        try chooseFixture()
        let receipt = app.staticTexts["sync.reconnectSuccess"].firstMatch
        XCTAssertTrue(receipt.waitForExistence(timeout: 30))
        XCTAssertTrue(app.buttons["Sync now"].firstMatch.exists)
        capture("Ready for explicit sync")
        tap("Done")
        XCTAssertTrue(try switcher().label.contains(folderName))
    }

    func testLinkedFolderReopensAndSyncsAnEdit() throws {
        try openFolder()
        XCTAssertTrue(row.waitForExistence(timeout: 60))
        XCTAssertTrue(try switcher().label.contains(folderName))
        app.showInboxFromSidebar()
        capture("Linked folder opened")
        app.terminate()
        app.launch()
        XCTAssertTrue(row.waitForExistence(timeout: 25))
        XCTAssertTrue(try switcher().label.contains(folderName))
        app.showInboxFromSidebar()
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
        app.showSidebarSync().tap()
        tap("Sync now")
        XCTAssertTrue(app.staticTexts["Saved to folder"].firstMatch.waitForExistence(timeout: 60))
        capture("Saved to folder")
        tap("Done")
        if UIDevice.current.userInterfaceIdiom == .phone { app.showInboxFromSidebar() }
        XCTAssertTrue(row.waitForExistence(timeout: 8))
    }

    private func switcher() throws -> XCUIElement {
        app.showVaultSidebar()
    }

    private func openFolder() throws {
        try switcher().tap()
        tap("Manage vaults")
        tap("Open local folder")
        try chooseFixture()
    }

    private func chooseFixture() throws {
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
        if UIDevice.current.userInterfaceIdiom == .phone { browseParent() }
        if !folder.waitForExistence(timeout: 2) { try openLocalContainer(in: files) }
        XCTAssertTrue(folder.waitForExistence(timeout: 8))
        folder.tap()
    }

    private func browseParent() {
        // Files often reopens inside the last folder. Return to its parent
        // before looking for a sibling fixture on the same local provider.
        let browse = app.tabBars["DOC.browsingModeTabBar"].buttons["Browse"].firstMatch
        if browse.exists && !browse.isSelected { browse.tap() }
        let backButton = NSPredicate(format: "label IN %@", ["Browse", "Tolaria", "Back"])
        if let parent = bar.buttons.matching(backButton).allElementsBoundByIndex.first(where: { $0.isHittable }) {
            parent.tap()
            capture("Parent in Files")
        }
    }

    private func openLocalContainer(in files: XCUIElement) throws {
        let location = UIDevice.current.userInterfaceIdiom == .pad ? "On My iPad" : "On My iPhone"
        let match = NSPredicate(format: "label == %@", location)
        let options = app.descendants(matching: .any).matching(match)
        XCTAssertTrue(options.firstMatch.waitForExistence(timeout: 6))
        let local = try XCTUnwrap(options.allElementsBoundByIndex.first { $0.isHittable })
        local.tap()
        let tolaria = files.cells["Tolaria, Container"].firstMatch
        if !tolaria.waitForExistence(timeout: 6), local.exists, local.isHittable { local.tap() }
        capture("Local provider")
        XCTAssertTrue(tolaria.waitForExistence(timeout: 15))
        tolaria.tap()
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
