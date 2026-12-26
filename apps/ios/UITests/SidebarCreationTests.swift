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
            app.navigationBars.buttons.firstMatch.tap()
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
