import XCTest

@MainActor
extension XCUIApplication {
    @discardableResult
    func showVaultSidebar() -> XCUIElement {
        let switcher = navigationBars.descendants(matching: .any)["vault.switcher"].firstMatch
        if !switcher.isHittable {
            if UIDevice.current.userInterfaceIdiom == .phone {
                XCTAssertTrue(buttons["library.more"].firstMatch.waitForExistence(timeout: 20))
                navigationBars.buttons.firstMatch.tap()
            } else {
                buttons["tablet.toggleSidebar"].firstMatch.tap()
            }
        }
        XCTAssertTrue(switcher.wait(for: \.isHittable, toEqual: true, timeout: 7))
        return switcher
    }

    func showSidebarSync() -> XCUIElement {
        showVaultSidebar()
        let sync = navigationBars.buttons["sidebar.sync"].firstMatch
        XCTAssertTrue(sync.wait(for: \.isHittable, toEqual: true, timeout: 7))
        return sync
    }

    func showInboxFromSidebar() {
        let inbox = buttons["sidebar.Inbox"].firstMatch
        XCTAssertTrue(inbox.wait(for: \.isHittable, toEqual: true, timeout: 6))
        inbox.tap()
        XCTAssertTrue(buttons["library.more"].firstMatch.wait(for: \.isHittable, toEqual: true, timeout: 7))
    }
}
