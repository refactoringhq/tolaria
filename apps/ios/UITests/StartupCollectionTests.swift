import XCTest

extension StartupInteractionTests {
    func testPreviewFolderIncludesDescendantsAndOpensTheChosenNote() throws {
        try browsePreview(group: "folders", destination: "folder.Work")
        let row = app.buttons["note.Work/Design/Icons.md"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 3))
        XCTAssertTrue(app.buttons[meeting].firstMatch.exists)
        XCTAssertFalse(app.buttons["note.Personal/Weekend.md"].firstMatch.exists)
        XCTAssertFalse(app.textViews["note-text"].firstMatch.exists)
        capture("Work preview")
        row.tap()
        let field = app.textViews["note-text"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 18))
        XCTAssertTrue((field.value as? String)?.contains("Try a lighter star") == true)
        capture("Icons after loading")
    }

    func testPreviewTypeKeepsArchivedFilterThroughPreparation() throws {
        try browsePreview(group: "types", destination: "type.Meeting")
        let archived = app.buttons["Archived (1)"].firstMatch
        XCTAssertTrue(archived.waitForExistence(timeout: 3))
        XCTAssertTrue(app.buttons[meeting].firstMatch.exists)
        XCTAssertFalse(app.buttons["note.Work/Launch plan.md"].firstMatch.exists)
        capture("Meeting preview")
        archived.tap()
        let row = app.buttons["note.Work/Design/Spring review.md"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 3))
        XCTAssertFalse(app.buttons[meeting].firstMatch.exists)
        XCTAssertFalse(app.textViews["note-text"].firstMatch.exists)
        capture("Archived preview")
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 18))
        XCTAssertTrue(archived.isSelected)
        XCTAssertTrue(row.isHittable)
        if app.buttons["tablet.toggleList"].firstMatch.exists {
            app.verifyDocument("Spring review.md")
        } else {
            app.verifyDocument(nil)
        }
        capture("Archived after loading")
    }

    func testLandscapeSidebarOpensABookFromALargePreview() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_PREVIEW_LARGE"] == "1")
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad)
        let previous = XCUIDevice.shared.orientation
        defer { XCUIDevice.shared.orientation = previous }
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 20))
        app.terminate()
        XCUIDevice.shared.orientation = .landscapeLeft
        app.launchEnvironment["TOLARIA_PREPARATION_DELAY_MS"] = "14000"
        app.launch()
        let books = app.buttons["startup.type.Book"].firstMatch
        XCTAssertTrue(books.waitForExistence(timeout: 8))
        capture("Landscape sidebar")
        books.tap()
        let title = "Book 998.md"
        let row = app.buttons["note.Reference/1/" + title].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        XCTAssertFalse(app.textViews["note-text"].firstMatch.exists)
        capture("Cached books")
        row.tap()
        capture("Book selected")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 35))
        app.verifyDocument(title)
        XCTAssertTrue((editor.value as? String)?.contains("Reference 0-998") == true)
        XCTAssertTrue(row.isSelected)
        capture("Book from disk")
        verifySidebarRows()
    }

    func testCompactSidebarOpensBookCollection() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_PREVIEW_LARGE"] == "1")
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .phone)
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 20))
        app.navigationBars.buttons.firstMatch.tap()
        XCTAssertTrue(app.buttons["sidebar.Book"].firstMatch.waitForExistence(timeout: 5))
        capture("Phone sidebar")
        verifySidebarRows()
        app.buttons["sidebar.Book"].firstMatch.tap()
        XCTAssertTrue(app.buttons["note.Reference/1/Book 998.md"].firstMatch.waitForExistence(timeout: 6))
        capture("Books on phone")
    }

    private func verifySidebarRows() {
        let inbox = app.buttons["sidebar.Inbox"].firstMatch
        XCTAssertTrue(inbox.isHittable)
        for (name, count) in [("All Notes", "5,999"), ("Book", "5,994"), ("Meeting", "1")] {
            let item = app.buttons["sidebar." + name].firstMatch
            XCTAssertTrue(item.isHittable)
            XCTAssertTrue(item.label.contains(count), item.label)
            XCTAssertEqual(item.frame.height, inbox.frame.height, accuracy: 1, name)
        }
    }

    func testCreateFromArchivedPreviewWaitsForVerifiedType() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_PREVIEW_CREATE"] == "1")
        try browsePreview(group: "types", destination: "type.Meeting")
        let archived = app.buttons["Archived (1)"].firstMatch
        XCTAssertTrue(archived.waitForExistence(timeout: 3))
        archived.tap()
        let row = app.buttons["note.Work/Design/Spring review.md"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 3))
        app.buttons["library.compose"].firstMatch.tap()
        XCTAssertFalse(app.textViews["note-text"].firstMatch.exists)
        capture("Creation queued")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 18))
        editor.typeText("Forecast review")
        XCTAssertTrue((editor.value as? String)?.contains("# Forecast review") == true)
        app.buttons["note.done"].firstMatch.tap()
        XCTAssertFalse(app.alerts.firstMatch.exists)
        capture("Created Meeting")
        app.terminate()
        app.launchEnvironment["TOLARIA_PREPARATION_DELAY_MS"] = nil
        app.launch()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 10))
        let titles = app.markdownRows.matching(NSPredicate(format: "label CONTAINS 'Forecast review'"))
        XCTAssertTrue(titles.firstMatch.waitForExistence(timeout: 5))
        XCTAssertEqual(titles.count, 1)
        titles.firstMatch.tap()
        let metadata = app.buttons["note.metadata"].firstMatch
        XCTAssertTrue(metadata.waitForExistence(timeout: 6))
        XCTAssertTrue(metadata.label.contains("Meeting"), metadata.label)
        XCTAssertTrue((editor.value as? String)?.contains("# Forecast review") == true)
        capture("Saved Meeting")
    }

    // The test runner moves Work out of the disposable vault while the catalog is being prepared.
    func testUnavailablePreviewFolderDoesNotCreateElsewhere() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_PREVIEW_MOVE"] == "1")
        try browsePreview(group: "folders", destination: "folder.Work")
        XCTAssertTrue(app.buttons[meeting].firstMatch.waitForExistence(timeout: 3))
        app.buttons["library.compose"].firstMatch.tap()
        capture("Folder creation queued")
        let message = "Files or folders have changed. Check for recent edits or a name conflict before trying again."
        XCTAssertTrue(app.alerts.staticTexts[message].firstMatch.waitForExistence(timeout: 18))
        XCTAssertFalse(app.textViews["note-text"].firstMatch.exists)
        capture("Stale folder rejected")
    }

    func testFinishBrowsingFoldersWhenPreparationEnds() throws {
        try holdStartupMenu()
        let work = app.buttons["startup.folder.Work"].firstMatch
        XCTAssertTrue(work.isHittable)
        work.tap()
        let icons = app.buttons["note.Work/Design/Icons.md"].firstMatch
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 8))
        capture("After choosing Work")
        XCTAssertTrue(icons.isHittable)
        XCTAssertFalse(app.buttons["note.Personal/Weekend.md"].firstMatch.exists)
    }

    func testDismissMenuAfterPreparationShowsOriginalCollection() throws {
        try holdStartupMenu()
        let corner = app.coordinate(withNormalizedOffset: CGVector(dx: 0.94, dy: 0.90))
        corner.tap()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 8))
        XCTAssertTrue(app.buttons["note.Personal/Weekend.md"].firstMatch.isHittable)
        XCTAssertFalse(app.buttons["startup.browse"].firstMatch.exists)
        capture("After dismissal")
    }

    private func holdStartupMenu() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_CACHED_COLLECTIONS"] == "1")
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 12))
        app.terminate()
        app.launchEnvironment["TOLARIA_PREPARATION_DELAY_MS"] = "9000"
        app.launch()
        let browse = app.buttons["startup.browse"].firstMatch
        XCTAssertTrue(browse.waitForExistence(timeout: 5))
        capture("Before browsing")
        browse.tap()
        let folders = app.buttons["startup.folders"].firstMatch
        XCTAssertTrue(folders.waitForExistence(timeout: 3))
        folders.tap()
        let work = app.buttons["startup.folder.Work"].firstMatch
        XCTAssertTrue(work.waitForExistence(timeout: 3))
        capture("Folder menu during loading")
        // Keep the submenu open across the controlled nine-second loading interval.
        RunLoop.current.run(until: Date().addingTimeInterval(10))
        capture("Folder menu after loading")
        XCTAssertTrue(work.exists)
    }

    private func browsePreview(group: String, destination: String) throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_CACHED_COLLECTIONS"] == "1")
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 12))
        app.terminate()
        app.launchEnvironment["TOLARIA_PREPARATION_DELAY_MS"] = "16000"
        app.launch()
        let browse = app.buttons["startup.browse"].firstMatch
        XCTAssertTrue(browse.waitForExistence(timeout: 5))
        browse.tap()
        let menu = app.buttons["startup." + group].firstMatch
        let visible = menu.waitForExistence(timeout: 2)
        capture("Browse while loading")
        XCTAssertTrue(visible)
        menu.tap()
        let item = app.buttons["startup." + destination].firstMatch
        XCTAssertTrue(item.waitForExistence(timeout: 3))
        capture("Choose " + group)
        item.tap()
    }
}
