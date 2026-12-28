import XCTest

@MainActor
final class TaskAppearanceTests: XCTestCase {
    let app = XCUIApplication()
    private var field: XCUIElement { app.textViews["note-text"].firstMatch }
    private var first: XCUIElement { app.buttons["Confirm the room"].firstMatch }
    private var second: XCUIElement { app.buttons["Invite the design team"].firstMatch }
    private var last: XCUIElement { app.buttons["Share the release notes"].firstMatch }

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        try openFixture()
    }

    private func openFixture() throws {
        guard let tag = ProcessInfo.processInfo.environment["TOLARIA_SECTION_FIXTURE"] else {
            throw XCTSkip("Requires a disposable Launch meeting checklist")
        }
        app.launch()
        let row = app.buttons["note.Launch meeting \(tag).md"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 20))
        row.tap()
        XCTAssertTrue(first.waitForExistence(timeout: 7))
        XCTAssertTrue(field.exists)
    }

    func testTitleAndTaskTargetsInStyledNote() {
        let metadata = app.buttons["note.metadata"].firstMatch
        XCTAssertTrue(metadata.waitForExistence(timeout: 5))
        capture("Title and task targets")
        let top = first.frame.midY - metadata.frame.midY
        XCTAssertLessThanOrEqual(top, 104, "One title and a Markdown separator at default text size")
        checkTargets()
    }

    func testCompletedTaskUsesTheAccentInBothModes() throws {
        capture("Styled checklist")
        try checkAccent()
        switchReader()
        capture("Reading checklist")
        try checkAccent()
        checkTargets()
    }

    private func checkTargets() {
        for button in [first, second, last] {
            XCTAssertTrue(button.isHittable)
            XCTAssertEqual(button.frame.height, 36, accuracy: 0.5)
            XCTAssertEqual(button.frame.width, 44, accuracy: 0.01)
        }
        XCTAssertEqual(second.frame.midY - first.frame.midY, 36, accuracy: 2)
        XCTAssertLessThanOrEqual(first.frame.maxY, second.frame.minY + 0.5)
        XCTAssertLessThanOrEqual(second.frame.maxY, last.frame.minY + 0.5)
    }

    private func checkAccent() throws {
        XCTAssertTrue(first.isSelected)
        XCTAssertFalse(second.isSelected)
        let filled = try blueArea(in: first)
        let outline = try blueArea(in: second)
        XCTAssertGreaterThan(filled, 120)
        XCTAssertGreaterThan(outline, 25, "An open task needs a blue ring in both modes")
        XCTAssertLessThan(outline, filled / 2, "Only a completed task should be filled")
    }

    // Count accent coverage at one pixel per point, independent of screen scale.
    private func blueArea(in button: XCUIElement) throws -> Int {
        let source = try XCTUnwrap(button.screenshot().image.cgImage)
        let size = 44
        var rgba = [UInt8](repeating: 0, count: size * size * 4)
        try rgba.withUnsafeMutableBytes { pixels in
            let context = try XCTUnwrap(CGContext(
                data: pixels.baseAddress, width: size, height: size, bitsPerComponent: 8, bytesPerRow: size * 4,
                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
            ))
            context.draw(source, in: CGRect(x: 0, y: 0, width: size, height: size))
        }
        return stride(from: 0, to: rgba.count, by: 4).filter { offset in
            let blue = Int(rgba[offset + 2])
            return blue > Int(rgba[offset + 1]) + 50 && blue > Int(rgba[offset]) + 80
        }.count
    }

    func testToggleInEditorAndReadingViewAcrossRelaunch() throws {
        let original = try XCTUnwrap(field.value as? String)
        let changed = original.replacingOccurrences(of: "[ ] Invite", with: "[x] Invite")
        XCTAssertNotEqual(original, changed)
        second.tap()
        XCTAssertTrue(second.wait(for: \.isSelected, toEqual: true, timeout: 5))
        XCTAssertEqual(field.value as? String, changed)
        XCTAssertFalse(last.isSelected)
        XCTAssertFalse(app.buttons["note.done"].firstMatch.exists)
        capture("Checked in editor")
        try saveAndReopen()
        XCTAssertEqual(field.value as? String, changed)
        switchReader()
        XCTAssertTrue(second.isSelected)
        second.tap()
        XCTAssertTrue(second.wait(for: \.isSelected, toEqual: false, timeout: 5))
        XCTAssertTrue(first.isSelected)
        XCTAssertFalse(last.isSelected)
        capture("Restored in reader")
        switchReader()
        try saveAndReopen()
        XCTAssertEqual(field.value as? String, original)
        capture("Checklist after restart")
    }

    func testSwitchingToReadModePreservesTypingHistory() throws {
        let before = try XCTUnwrap(field.value as? String)
        field.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 106, dy: 21)).tap()
        field.typeKey("q", modifierFlags: [])
        let changed = try XCTUnwrap(field.value as? String)
        XCTAssertNotEqual(changed, before)
        tap("note.done")
        switchReader()
        switchReader()
        XCTAssertEqual(field.value as? String, changed)
        field.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 106, dy: 21)).tap()
        tap("note.undo")
        XCTAssertEqual(field.value as? String, before)
        tap("note.redo")
        XCTAssertEqual(field.value as? String, changed)
        tap("note.undo")
        tap("note.done")
        XCTAssertEqual(field.value as? String, before)
    }

    private func switchReader() {
        let reader = app.buttons["note.reader.task.3"].firstMatch
        let entering = !reader.exists
        let originalX = first.frame.midX
        tap("note.more")
        tap("note.reader.toggle")
        if entering {
            XCTAssertTrue(reader.waitForExistence(timeout: 5))
            capture("Reader position")
            XCTAssertEqual(reader.frame.midX, originalX, accuracy: 3)
            XCTAssertTrue(field.waitForNonExistence(timeout: 3))
        } else {
            XCTAssertTrue(reader.waitForNonExistence(timeout: 5))
        }
        let matches = app.buttons.matching(NSPredicate(format: "label == %@", "Confirm the room"))
        XCTAssertEqual(matches.count, 1)
        XCTAssertTrue(first.isHittable)
    }

    private func saveAndReopen() throws {
        tap("note.more")
        tap("File")
        tap("Save Note")
        app.terminate()
        try openFixture()
    }

    private func tap(_ name: String) {
        let condition = NSPredicate(format: "identifier == %@ OR label == %@", name, name)
        let options = app.buttons.matching(condition)
        XCTAssertTrue(options.firstMatch.waitForExistence(timeout: 6))
        guard let button = options.allElementsBoundByIndex.first(where: { $0.isHittable }) else {
            return XCTFail("No visible action for " + name)
        }
        button.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
