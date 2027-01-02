import XCTest

@MainActor
final class ListAppearanceTests: XCTestCase {
    private let app = XCUIApplication()
    private var lines: XCUIElement { app.segmentedControls["settings.previewLines"].firstMatch }
    private var thumbnails: XCUIElement { app.switches["settings.showThumbnails"].firstMatch }
    private var theme: XCUIElement { app.segmentedControls["settings.theme"].firstMatch }

    func testChoosePreviewLinesAndToggleThumbnailsAcrossLaunch() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        openSettings()
        let priorLines = try selection(in: lines)
        let priorTheme = try selection(in: theme)
        let priorImages = try XCTUnwrap(thumbnails.value as? String)
        let changedLines = priorLines == "3" ? "1" : "3"
        let changedTheme = priorTheme == "Dark" ? "Light" : "Dark"
        let changedImages = priorImages == "1" ? "0" : "1"
        capture("Original list preferences")

        choose(changedLines, in: lines)
        toggleThumbnails(expect: changedImages)
        choose(changedTheme, in: theme)
        capture("Updated list preferences")
        app.navigationBars["Settings"].buttons["Done"].firstMatch.tap()
        app.terminate()

        openSettings()
        XCTAssertEqual(try selection(in: lines), changedLines)
        XCTAssertEqual(try selection(in: theme), changedTheme)
        XCTAssertEqual(thumbnails.value as? String, changedImages)
        choose(priorTheme, in: theme)
        choose(priorLines, in: lines)
        toggleThumbnails(expect: priorImages)
    }

    private func openSettings() {
        app.launch()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 20))
        capture("Note list")
        let gear = app.buttons["sidebar.settings"].firstMatch
        if UIDevice.current.userInterfaceIdiom == .phone {
            app.navigationBars.buttons.firstMatch.tap()
        } else if !gear.isHittable {
            app.buttons["tablet.toggleSidebar"].firstMatch.tap()
        }
        XCTAssertTrue(gear.wait(for: \.isHittable, toEqual: true, timeout: 5))
        gear.tap()
        XCTAssertTrue(lines.waitForExistence(timeout: 6))
        XCTAssertTrue(theme.wait(for: \.isEnabled, toEqual: true, timeout: 5))
        XCTAssertTrue(thumbnails.isHittable)
    }

    private func selection(in control: XCUIElement) throws -> String {
        let selected = control.buttons.allElementsBoundByIndex.filter(\.isSelected)
        XCTAssertEqual(selected.count, 1)
        return try XCTUnwrap(selected.first?.label)
    }

    private func choose(_ label: String, in control: XCUIElement) {
        let button = control.buttons[label].firstMatch
        XCTAssertTrue(button.wait(for: \.isHittable, toEqual: true, timeout: 5))
        button.tap()
        XCTAssertTrue(button.wait(for: \.isSelected, toEqual: true, timeout: 5))
        XCTAssertTrue(control.wait(for: \.isEnabled, toEqual: true, timeout: 5))
    }

    private func toggleThumbnails(expect value: String) {
        thumbnails.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
        let changed = XCTNSPredicateExpectation(predicate: NSPredicate(format: "value == %@", value),
                                                object: thumbnails)
        XCTAssertEqual(XCTWaiter.wait(for: [changed], timeout: 5), .completed)
    }

    private func capture(_ name: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }
}
