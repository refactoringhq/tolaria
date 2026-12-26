import XCTest

@MainActor
final class VaultToolbarTests: XCTestCase {
    let app = XCUIApplication()

    func testListControlsStayReachableDuringALongRead() throws {
        continueAfterFailure = false
        let previous = XCUIDevice.shared.orientation
        defer { XCUIDevice.shared.orientation = previous }
        XCUIDevice.shared.orientation = .portrait
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["TOLARIA_READ_DELAY_MS"] = "9000"
        app.launch()

        let compose = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(compose.waitForExistence(timeout: 20))
        capture("Vault and sync controls")
        let bar = XCTAttachment(string: app.navigationBars.debugDescription)
        bar.lifetime = .keepAlways
        add(bar)
        let switcher = try visible("vault.switcher")
        let sync = try visible("sync.status")
        switcher.tap()
        let create = app.buttons["Create empty vault"].firstMatch
        XCTAssertTrue(create.waitForExistence(timeout: 5))
        capture("Vault choices")
        let manage = app.buttons["Manage vaults"].firstMatch
        XCTAssertTrue(manage.isHittable)
        manage.tap()
        let done = app.buttons["Done"].firstMatch
        XCTAssertTrue(done.waitForExistence(timeout: 5))
        done.tap()
        XCTAssertTrue(done.waitForNonExistence(timeout: 5))

        let rows = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'note.'"))
        try XCTUnwrap(rows.allElementsBoundByIndex.first { $0.isHittable }).tap()
        let cancel = app.buttons["note.read.cancel"].firstMatch
        XCTAssertTrue(cancel.waitForExistence(timeout: 4))
        capture("Read notice and compose")
        let clearOfToolbar = cancel.frame.maxY <= compose.frame.minY
        cancel.tap()
        XCTAssertTrue(cancel.waitForNonExistence(timeout: 4))
        XCTAssertTrue(sync.isHittable)
        sync.tap()
        XCTAssertTrue(done.waitForExistence(timeout: 5))
        capture("Local sync destination")
        XCTAssertTrue(clearOfToolbar, "The read notice should leave room for the bottom toolbar")
    }

    private func visible(_ id: String) throws -> XCUIElement {
        let options = app.navigationBars.descendants(matching: .any).matching(identifier: id)
        return try XCTUnwrap(options.allElementsBoundByIndex.first { $0.isHittable })
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
