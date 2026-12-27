import XCTest

@MainActor
final class VaultToolbarTests: XCTestCase {
    let app = XCUIApplication()

    func testSyncAndMoreAreAdjacentIndependentActions() throws {
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        XCTAssertTrue(app.buttons["library.compose"].firstMatch.waitForExistence(timeout: 20))
        let bar = XCTAttachment(string: app.navigationBars.debugDescription)
        bar.lifetime = .keepAlways
        add(bar)
        capture("List toolbar")
        let sync = app.navigationBars.buttons["sync.status"].firstMatch
        let more = app.navigationBars.buttons["library.more"].firstMatch
        XCTAssertTrue(sync.isHittable && more.isHittable)
        XCTAssertEqual(sync.frame.midY, more.frame.midY, accuracy: 1)
        let spacing = more.frame.minX - sync.frame.maxX
        XCTAssertGreaterThanOrEqual(spacing, -0.001)
        XCTAssertLessThanOrEqual(spacing, 8.001)
        XCTAssertGreaterThanOrEqual(sync.frame.width, 44)
        XCTAssertGreaterThanOrEqual(more.frame.width, 44)
        sync.tap()
        let done = app.buttons["Done"].firstMatch
        guard done.waitForExistence(timeout: 6) else { return XCTFail("Sync must open the vault panel") }
        capture("Local vault options")
        done.tap()
        XCTAssertTrue(done.waitForNonExistence(timeout: 5))
        more.tap()
        XCTAssertTrue(app.buttons["library.filter"].firstMatch.waitForExistence(timeout: 5))
        capture("List menu")
    }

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

    func testVaultNameAtStandardSize() throws {
        try checkVaultControls("UICTContentSizeCategoryL", caption: "Vault toolbar at standard size")
    }

    func testVaultNameAtAccessibilitySize() throws {
        try checkVaultControls("UICTContentSizeCategoryAccessibilityXL", caption: "Vault toolbar with large text")
    }

    func testVaultNameAtLargestAccessibilitySize() throws {
        try checkVaultControls("UICTContentSizeCategoryAccessibilityXXXL", caption: "Vault toolbar at largest size")
    }

    private func checkVaultControls(_ size: String, caption: String) throws {
        continueAfterFailure = false
        let previous = XCUIDevice.shared.orientation
        defer { XCUIDevice.shared.orientation = previous }
        XCUIDevice.shared.orientation = .portrait
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US",
                               "-UIPreferredContentSizeCategoryName", size]
        app.launch()
        XCTAssertTrue(app.buttons["library.compose"].firstMatch.waitForExistence(timeout: 20))
        let switcher = try visible("vault.switcher")
        let sync = try visible("sync.status")
        capture(caption)
        XCTAssertEqual(switcher.label, "Getting Started")
        let title = switcher.frame
        let status = sync.frame
        let more = try visible("library.more").frame
        print("Vault controls", size, "title", title, "sync", status, "more", more)
        XCTAssertFalse(title.intersects(status), "Vault \(title) and sync \(status)")
        XCTAssertFalse(status.intersects(more), "Sync \(status) and more \(more)")
        // XCTest subtracts fractional coordinates and can report 44 as 43.999999999999986.
        for frame in [title, status, more] {
            XCTAssertGreaterThanOrEqual(min(frame.width, frame.height), 44 - 0.001)
        }
        if UIDevice.current.userInterfaceIdiom == .pad {
            let toggle = try visible("tablet.toggleSidebar")
            XCTAssertFalse(title.intersects(toggle.frame), "Vault \(title) and sidebar \(toggle.frame)")
        }
        switcher.tap()
        let manage = app.buttons["Manage vaults"].firstMatch
        XCTAssertTrue(manage.waitForExistence(timeout: 5))
        XCTAssertTrue(manage.isHittable)
        capture(caption + " choices")
    }

    private func visible(_ id: String) throws -> XCUIElement {
        let options = app.navigationBars.descendants(matching: .any).matching(identifier: id)
        let control = options.allElementsBoundByIndex.first { $0.isHittable }
        if control == nil { add(XCTAttachment(string: app.debugDescription)) }
        return try XCTUnwrap(control, id)
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
