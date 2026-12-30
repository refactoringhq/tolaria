import XCTest

@MainActor
final class QuickOpenScopeTests: XCTestCase {
    let app = XCUIApplication()
    private var search: XCUIElement { app.buttons["library.search"].firstMatch }
    private var field: XCUIElement { app.searchFields["Search notes"].firstMatch }
    private var cancel: XCUIElement { app.buttons["Cancel"].firstMatch }
    private var meeting: XCUIElement { result("Work/Launch meeting.md") }
    private var project: XCUIElement { result("Work/Launch plan.md") }

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(search.wait(for: \.isHittable, toEqual: true, timeout: 20))
    }

    func testSearchStaysReachableAndCancelRestoresList() {
        let row = app.buttons["note.Work/Launch meeting.md"].firstMatch
        XCTAssertTrue(row.wait(for: \.isHittable, toEqual: true, timeout: 8))
        let start = row.frame
        capture("Collection")
        findLaunch()
        capture("Launch results")
        if UIDevice.current.userInterfaceIdiom == .phone {
            XCTAssertLessThanOrEqual(field.frame.maxY, project.frame.minY)
            XCTAssertEqual(field.frame.midY, cancel.frame.midY, accuracy: 3)
            XCTAssertGreaterThanOrEqual(cancel.frame.height, 44)
            let keyboard = app.keyboards.firstMatch
            if keyboard.exists { XCTAssertLessThanOrEqual(field.frame.maxY, keyboard.frame.minY) }
        }
        cancel.tap()
        XCTAssertTrue(field.waitForNonExistence(timeout: 6))
        XCTAssertTrue(search.isHittable)
        XCTAssertEqual(row.frame.minY, start.minY, accuracy: 1)
        capture("Collection restored")
    }

    func testCollectionAndTypeNarrowSearchWithoutLosingQuery() {
        findLaunch()
        let scope = app.segmentedControls["search.scope"].firstMatch
        XCTAssertTrue(scope.waitForExistence(timeout: 3))
        scope.buttons["Inbox"].tap()
        XCTAssertTrue(project.waitForNonExistence(timeout: 4))
        XCTAssertTrue(meeting.isHittable)
        capture("Inbox results")
        scope.buttons["All Notes"].tap()
        XCTAssertTrue(project.waitForExistence(timeout: 4))
        let type = app.buttons["search.type.Meeting"].firstMatch
        type.tap()
        XCTAssertTrue(project.waitForNonExistence(timeout: 4))
        XCTAssertTrue(meeting.isHittable)
        XCTAssertEqual(field.value as? String, "Launch")
        capture("Meeting filter")
        type.tap()
        XCTAssertTrue(project.waitForExistence(timeout: 4))
        field.typeKey(.downArrow, modifierFlags: [])
        XCTAssertTrue(meeting.wait(for: \.isSelected, toEqual: true, timeout: 4))
        field.typeText("\n")
        let editor = app.buttons["editor-filename-action"].firstMatch
        XCTAssertTrue(editor.wait(for: \.label, toEqual: "Launch meeting.md", timeout: 7))
        capture("Opened meeting")
    }

    func testBroadenAnEmptyFolderSearchAndDismissWithCommandPeriod() {
        search.tap()
        XCTAssertTrue(field.wait(for: \.isHittable, toEqual: true, timeout: 6))
        chooseFilter("search.folder.Work")
        app.typeText("Dolomites")
        let reset = app.buttons["search.broaden"].firstMatch
        let available = reset.wait(for: \.isHittable, toEqual: true, timeout: 5)
        capture("Empty folder search")
        XCTAssertTrue(available)
        reset.tap()
        let place = result("Travel/Dolomites in July.md")
        XCTAssertTrue(place.wait(for: \.isHittable, toEqual: true, timeout: 5))
        XCTAssertEqual(field.value as? String, "Dolomites")
        capture("Broader results")
        // CheckEscape.swift sends real Escape events. XCTest can drop that key on iOS 18.
        app.typeKey(".", modifierFlags: .command)
        XCTAssertTrue(field.waitForNonExistence(timeout: 5))
        XCTAssertTrue(search.isHittable)
    }

    func testFavoriteSearchCanReturnToUnfilteredResults() {
        search.tap()
        XCTAssertTrue(field.wait(for: \.isHittable, toEqual: true, timeout: 6))
        let favorite = app.buttons["search.favorite"].firstMatch
        chooseFilter("search.favorite")
        XCTAssertTrue(result("Travel/Dolomites in July.md").isHittable)
        XCTAssertFalse(meeting.exists)
        capture("Favorites")
        if UIDevice.current.userInterfaceIdiom == .phone {
            field.typeText(XCUIKeyboardKey.delete.rawValue)
        } else {
            favorite.tap()
        }
        XCTAssertTrue(meeting.waitForExistence(timeout: 4))
        XCTAssertFalse(favorite.isSelected)
        capture("All results restored")
    }

    private func chooseFilter(_ id: String) {
        // The iPad panel moves when the keyboard appears, after the field is already hittable.
        let chip = app.buttons[id].firstMatch
        XCTAssertTrue(chip.wait(for: \.isHittable, toEqual: true, timeout: 5))
        var previous = chip.frame
        let steady = NSPredicate { object, _ in
            guard let element = object as? XCUIElement else { return false }
            let frame = element.frame
            defer { previous = frame }
            return frame == previous && element.isHittable
        }
        let stable = XCTNSPredicateExpectation(predicate: steady, object: chip)
        XCTAssertEqual(XCTWaiter.wait(for: [stable], timeout: 5), .completed)
        chip.tap()
        XCTAssertTrue(chip.wait(for: \.isSelected, toEqual: true, timeout: 4))
    }

    private func findLaunch() {
        search.tap()
        let ready = field.wait(for: \.isHittable, toEqual: true, timeout: 6)
        capture("Search opened")
        if !ready { add(XCTAttachment(string: app.debugDescription)) }
        XCTAssertTrue(ready)
        app.typeText("Launch")
        XCTAssertTrue(project.waitForExistence(timeout: 5))
    }

    private func result(_ path: String) -> XCUIElement {
        let predicate = NSPredicate(format: "label CONTAINS %@ AND NOT (identifier BEGINSWITH 'note.')", path)
        return app.buttons.matching(predicate).firstMatch
    }

    private func capture(_ name: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }
}
