import XCTest

@MainActor
final class SidebarCreationTests: XCTestCase {
    let app = XCUIApplication()
    private var phone: Bool { UIDevice.current.userInterfaceIdiom == .phone }

    private enum Section: String {
        case view, folder
        var item: String { self == .view ? "view.views/active-projects.yml" : "sidebar.attachments" }
        var field: String { self == .view ? "view.name" : "file.name" }
        var confirm: String { self == .view ? "view.save" : "file.confirmName" }
        var prefix: String { self == .view ? "Week " : "Maps " }
    }

    func testCreateViewFromTheCollapsedSectionAndReopen() {
        exercise(.view)
    }

    func testCreateRootFolderFromTheCollapsedSectionAndReopen() {
        exercise(.folder)
    }

    func testCreatedSubfolderIsVisibleBelowItsParent() {
        let title = "Sketch " + String(UUID().uuidString.prefix(6))
        launchSidebar()
        tap("types.collapse")
        let folder = app.buttons[Section.folder.item].firstMatch
        reveal(folder)
        XCTAssertTrue(folder.isHittable)
        folder.press(forDuration: 0.75)
        tap("Create folder")
        fill(app.textFields[Section.folder.field].firstMatch, with: title)
        tap(Section.folder.confirm)
        let child = app.buttons["sidebar." + title].firstMatch
        XCTAssertTrue(child.waitForExistence(timeout: 7))
        capture("Saved subfolder in sidebar")
        XCTAssertTrue(child.isHittable)
    }

    func testCustomizeTypesWhileCollapsed() {
        launchSidebar()
        tap("types.collapse")
        tap("types.manage")
        XCTAssertTrue(app.switches["type.visible.Note"].firstMatch.waitForExistence(timeout: 5))
        capture("Customize collapsed Types")
        tap("Done")
        XCTAssertFalse(app.buttons["sidebar.Project"].firstMatch.exists)
    }

    func testRenameKeepsUnchangedAndOccupiedNamesOutOfTheWriteQueue() throws {
        let field = try folderForm("Rename folder")
        XCTAssertEqual(field.value as? String, "Field")
        let confirm = app.buttons["file.confirmName"].firstMatch
        capture("Original folder name")
        XCTAssertFalse(confirm.isEnabled)
        replace(field, with: "field NOTES")
        capture("Existing sibling")
        assertOccupied(confirm)
        replace(field, with: "Guide.md")
        assertOccupied(confirm)
        replace(field, with: "CON")
        capture("Reserved name")
        XCTAssertFalse(confirm.isEnabled)
        XCTAssertTrue(app.staticTexts["This folder name isn’t allowed."].firstMatch.exists)
        replace(field, with: "Field trip")
        XCTAssertTrue(confirm.isEnabled)
        tap("Cancel")
        XCTAssertTrue(field.waitForNonExistence(timeout: 4))
        XCTAssertTrue(app.buttons["sidebar.Field"].firstMatch.exists)
    }

    func testCreateChecksOnlyTheChosenParentAndIncludesAttachments() throws {
        let field = try folderForm("Create folder")
        let confirm = app.buttons["file.confirmName"].firstMatch
        fill(field, with: "maps")
        capture("Subfolder already exists")
        assertOccupied(confirm)
        replace(field, with: "LAKE.png")
        capture("Existing picture")
        assertOccupied(confirm)
        replace(field, with: "bad:name")
        XCTAssertFalse(confirm.isEnabled)
        replace(field, with: "Field notes")
        XCTAssertTrue(confirm.isEnabled)
        tap("Cancel")
        XCTAssertTrue(field.waitForNonExistence(timeout: 4))
    }

    func testNewChildCanShareAnotherParentsNameAcrossRelaunch() throws {
        let field = try folderForm("Create folder")
        fill(field, with: "Field notes")
        tap("file.confirmName")
        XCTAssertTrue(field.waitForNonExistence(timeout: 7))
        let rows = app.buttons.matching(identifier: "sidebar.Field notes")
        XCTAssertEqual(rows.count, 2)
        app.terminate()
        launchSidebar()
        reveal(rows.element(boundBy: 1))
        XCTAssertEqual(rows.count, 2)
        capture("Two folders with the same name after relaunch")
    }

    func testRenamingFolderPreservesSiblingAndReopensTheMovedNote() throws {
        try renameFixture()
        tap("note.Field trip/Maps/Stop.md")
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        XCTAssertTrue((editor.value as? String)?.contains("![Lake](../lake.png)") == true)
        capture("Moved note after relaunch")
    }

    func testUndoAfterRelaunchRestoresTheWholeFolder() throws {
        try renameFixture()
        tap("library.more")
        tap("Undo")
        let original = app.buttons["note.Field/Maps/Stop.md"].firstMatch
        XCTAssertTrue(original.waitForExistence(timeout: 8))
        app.terminate()
        app.launch()
        XCTAssertTrue(original.waitForExistence(timeout: 15))
        XCTAssertFalse(app.buttons["note.Field trip/Maps/Stop.md"].firstMatch.exists)
        capture("Original folder after Undo and relaunch")
    }

    private func renameFixture() throws {
        let field = try folderForm("Rename folder")
        replace(field, with: "Field trip")
        tap("file.confirmName")
        XCTAssertTrue(field.waitForNonExistence(timeout: 8))
        let moved = app.buttons["sidebar.Field trip"].firstMatch
        reveal(moved)
        XCTAssertTrue(moved.waitForExistence(timeout: 6))
        XCTAssertTrue(app.buttons["sidebar.Field notes"].firstMatch.exists)
        capture("Renamed folder with sibling")
        app.terminate()
        app.launch()
        XCTAssertTrue(app.buttons["note.Field trip/Maps/Stop.md"].firstMatch.waitForExistence(timeout: 16))
        XCTAssertTrue(app.buttons["note.Field notes/Keep.md"].firstMatch.exists)
        XCTAssertFalse(app.buttons["note.Field/Maps/Stop.md"].firstMatch.exists)
        capture("Reopened folder paths")
    }

    private func folderForm(_ action: String) throws -> XCUIElement {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_FOLDER_FIXTURE"] == "1")
        launchSidebar()
        let folder = app.buttons["sidebar.Field"].firstMatch
        reveal(folder)
        XCTAssertTrue(folder.isHittable)
        folder.press(forDuration: 0.8)
        tap(action)
        let field = app.textFields["file.name"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        return field
    }

    private func replace(_ field: XCUIElement, with value: String) {
        field.tap()
        let count = (field.value as? String)?.count ?? 0
        field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: count) + value)
        XCTAssertEqual(field.value as? String, value)
    }

    private func assertOccupied(_ confirm: XCUIElement) {
        XCTAssertFalse(confirm.isEnabled)
        XCTAssertTrue(app.staticTexts["An item with this name already exists."].firstMatch.exists)
        XCTAssertFalse(app.alerts.firstMatch.exists)
    }

    private func exercise(_ section: Section) {
        let title = section.prefix + String(UUID().uuidString.prefix(6))
        launchSidebar()
        if section == .folder { tap("types.collapse") }
        cancelAndReopen(section)
        let field = app.textFields[section.field].firstMatch
        fill(field, with: title)
        capture("Create " + title)
        tap(section.confirm)
        XCTAssertTrue(field.waitForNonExistence(timeout: 7))
        let saved = section == .view
            ? app.buttons.containing(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
            : app.buttons["sidebar." + title].firstMatch
        verify(saved, item: section)
    }

    private func cancelAndReopen(_ section: Section) {
        let previous = app.buttons[section.item].firstMatch
        if section == .folder { reveal(previous) }
        XCTAssertTrue(previous.waitForExistence(timeout: 5))
        capture(section.rawValue + " section")
        tap(section.rawValue + ".collapse")
        XCTAssertTrue(previous.waitForNonExistence(timeout: 5))
        tap(section.rawValue + ".create")
        let name = app.textFields[section.field].firstMatch
        XCTAssertTrue(name.waitForExistence(timeout: 5))
        tap("Cancel")
        XCTAssertTrue(name.waitForNonExistence(timeout: 5))
        XCTAssertFalse(previous.exists)
        capture(section.rawValue + " collapsed")
        tap(section.rawValue + ".create")
    }

    private func verify(_ saved: XCUIElement, item: Section) {
        let created = saved.waitForExistence(timeout: 6)
        capture("Saved " + item.rawValue + " in sidebar")
        XCTAssertTrue(created)
        XCTAssertTrue(saved.isHittable, "The created row should be visible without manual scrolling")
        app.terminate()
        launchSidebar()
        if item == .folder { tap("types.collapse") }
        reveal(saved)
        XCTAssertTrue(saved.waitForExistence(timeout: 6))
        capture("Reopened " + item.rawValue)
    }

    private func launchSidebar() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(app.buttons["library.compose"].firstMatch.waitForExistence(timeout: 14))
        if phone {
            // The cached Inbox also has Compose. Wait for the live navigation bar.
            let bar = app.navigationBars.firstMatch
            XCTAssertTrue(bar.buttons["vault.switcher"].firstMatch.waitForExistence(timeout: 8))
            let back = bar.buttons.firstMatch
            XCTAssertTrue(back.wait(for: \.isHittable, toEqual: true, timeout: 5))
            back.tap()
        } else if !app.buttons["sidebar.Inbox"].firstMatch.isHittable {
            tap("tablet.toggleSidebar")
        }
        XCTAssertTrue(app.buttons["sidebar.Inbox"].firstMatch.waitForExistence(timeout: 5))
    }

    private func fill(_ field: XCUIElement, with value: String) {
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        field.tap()
        field.typeText(value)
        XCTAssertEqual(field.value as? String, value)
    }

    private func reveal(_ control: XCUIElement) {
        let item = NSPredicate(format: "identifier BEGINSWITH 'sidebar.'")
        let list = app.collectionViews.containing(item).firstMatch
        guard list.exists else { return }
        for _ in 0..<3 {
            if control.exists && control.isHittable { break }
            list.swipeUp(velocity: 650)
        }
    }

    private func tap(_ id: String) {
        let control = app.buttons[id].firstMatch
        if id.hasPrefix("folder.") || id.hasPrefix("types.") { reveal(control) }
        XCTAssertTrue(control.waitForExistence(timeout: 6), id)
        let buttons = app.buttons.matching(NSPredicate(format: "identifier == %@ OR label == %@", id, id))
        guard let visible = buttons.allElementsBoundByIndex.first(where: { $0.isHittable }) else {
            add(XCTAttachment(string: app.debugDescription))
            return XCTFail("No visible " + id)
        }
        visible.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
