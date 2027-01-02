import XCTest

@MainActor
final class EditorExamplesFlowTests: XCTestCase {
    private let app = XCUIApplication()

    func testPracticeTaskSurvivesModeChangesAndResetLeavesTheNoteAlone() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        tap("library.compose")
        let note = app.textViews["note-text"].firstMatch
        XCTAssertTrue(note.waitForExistence(timeout: 10))
        note.typeText("Trip\n\n## Route")
        tap("note.done")
        let original = try XCTUnwrap(note.value as? String)
        tap("note.jump")
        tap("note.jump.examples")
        tap("note.jump.source")
        let sample = app.textViews["note.jump.sample"].firstMatch
        XCTAssertTrue(sample.waitForExistence(timeout: 5))
        let fixture = try XCTUnwrap(sample.value as? String)
        XCTAssertTrue(fixture.contains("flowchart LR"))
        sample.tap()
        sample.typeKey("a", modifierFlags: .command)
        sample.typeText("- [ ] Beach")
        tap("note.jump.source")
        let task = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'note.task.'")).firstMatch
        XCTAssertTrue(task.wait(for: \.isHittable, toEqual: true, timeout: 5))
        task.tap()
        XCTAssertTrue(task.wait(for: \.isSelected, toEqual: true, timeout: 5))
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = "Practice checklist"
        image.lifetime = .keepAlways
        add(image)
        tap("note.jump.source")
        XCTAssertEqual(sample.value as? String, "- [x] Beach")
        tap("note.jump.reset")
        tap("Discard")
        XCTAssertTrue(sample.wait(for: \.isHittable, toEqual: true, timeout: 5))
        XCTAssertEqual(sample.value as? String, fixture)
        app.navigationBars["Editor examples"].buttons.firstMatch.tap()
        tap("Close table of contents")
        XCTAssertTrue(note.wait(for: \.isHittable, toEqual: true, timeout: 5))
        XCTAssertEqual(note.value as? String, original)
    }

    private func tap(_ id: String) {
        let item = app.buttons[id].firstMatch
        XCTAssertTrue(item.wait(for: \.isHittable, toEqual: true, timeout: 12), id)
        item.tap()
    }
}
