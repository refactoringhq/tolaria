import XCTest

@MainActor
final class InspectorOverviewTests: XCTestCase {
    private let app = XCUIApplication()

    func testOverviewKeepsTypeStatusAndFolderTogetherAndCancelsTheMove() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let notes = NSPredicate(format: "identifier BEGINSWITH 'note.' AND identifier ENDSWITH[c] '.md'")
        let first = app.buttons.matching(notes).firstMatch
        XCTAssertTrue(first.waitForExistence(timeout: 15))
        let path = String(first.identifier.dropFirst("note.".count))
        first.tap()
        let text = app.textViews["note-text"].firstMatch
        XCTAssertTrue(text.waitForExistence(timeout: 6))
        let before = text.value as? String
        app.buttons["note.properties"].firstMatch.tap()
        let close = app.buttons["inspector.close"].firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 5))
        capture("Properties at rest")
        let folder = app.buttons["inspector.folder"].firstMatch
        XCTAssertTrue(folder.waitForExistence(timeout: 3))
        let type = app.buttons["inspector.type"].firstMatch
        let status = app.buttons.matching(NSPredicate(
            format: "identifier IN %@", ["inspector.edit.status", "inspector.suggest.status"]
        ))
        XCTAssertEqual(status.count, 1)
        XCTAssertTrue(type.isHittable && status.firstMatch.isHittable && folder.isHittable)
        XCTAssertLessThan(type.frame.midY, status.firstMatch.frame.midY)
        XCTAssertLessThan(status.firstMatch.frame.midY, folder.frame.midY)
        let parent = (path as NSString).deletingLastPathComponent
        if !parent.isEmpty { XCTAssertEqual(folder.value as? String, parent) }
        checkToolbar(close)
        folder.tap()
        let root = app.buttons["move.destination."].firstMatch
        XCTAssertTrue(root.waitForExistence(timeout: 5))
        XCTAssertTrue(folder.isHittable)
        XCTAssertLessThan(folder.frame.midY, root.frame.midY)
        XCTAssertTrue(close.isHittable)
        capture("Folder picker")
        folder.tap()
        XCTAssertTrue(root.waitForNonExistence(timeout: 5))
        XCTAssertTrue(folder.wait(for: \.isHittable, toEqual: true, timeout: 5))
        close.tap()
        XCTAssertTrue(text.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCTAssertEqual(text.value as? String, before)
    }

    private func checkToolbar(_ close: XCUIElement) {
        if UIDevice.current.userInterfaceIdiom == .pad {
            XCTAssertLessThan(close.frame.midX, app.buttons["inspector.add"].firstMatch.frame.midX)
            return
        }
        let resize = app.buttons["inspector.resize"].firstMatch
        XCTAssertTrue(resize.isHittable)
        XCTAssertLessThan(close.frame.midX, resize.frame.midX)
        let center = app.frame.height * 0.3
        resize.tap()
        XCTAssertTrue(resize.wait(for: \.label, toEqual: "Collapse properties", timeout: 5))
        XCTAssertLessThan(close.frame.midY, center)
        capture("Expanded Properties")
        resize.tap()
        XCTAssertTrue(resize.wait(for: \.label, toEqual: "Expand properties", timeout: 5))
        XCTAssertGreaterThan(close.frame.midY, center)
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
