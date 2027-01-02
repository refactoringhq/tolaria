import XCTest

@MainActor
extension XCUIElement {
    func revealFavoriteTray() {
        let leading = UIDevice.current.userInterfaceIdiom == .pad
        let start = coordinate(withNormalizedOffset: CGVector(dx: leading ? 0.15 : 0.85, dy: 0.5))
        let end = coordinate(withNormalizedOffset: CGVector(dx: leading ? 0.57 : 0.43, dy: 0.5))
        start.press(forDuration: 0.05, thenDragTo: end, withVelocity: .default, thenHoldForDuration: 0.15)
    }

    func dismissFavoriteTray() {
        let offset: CGFloat = UIDevice.current.userInterfaceIdiom == .pad ? 0.85 : 0.15
        coordinate(withNormalizedOffset: CGVector(dx: offset, dy: 0.5)).tap()
    }
}

@MainActor
extension XCUIApplication {
    func fileInboxNote(_ row: XCUIElement) {
        if UIDevice.current.userInterfaceIdiom == .pad {
            // Stop short of the leading full swipe, which toggles Favorite.
            row.revealFavoriteTray()
            let file = buttons["swipe.file"].firstMatch
            XCTAssertTrue(file.wait(for: \.isHittable, toEqual: true, timeout: 2))
            XCTAssertEqual(file.label, "Mark as Organized")
            file.tap()
        } else {
            row.swipeLeft(velocity: .fast)
            let organize = buttons["Mark as Organized"].firstMatch
            if organize.exists && organize.isHittable { organize.tap() }
        }
    }
}
