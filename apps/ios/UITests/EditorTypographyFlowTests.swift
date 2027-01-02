import XCTest

@MainActor
final class EditorTypographyFlowTests: XCTestCase {
    private let app = XCUIApplication()
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var fonts: XCUIElement { app.segmentedControls["settings.font"].firstMatch }
    private var stepper: XCUIElement { app.steppers["settings.textSize"].firstMatch }
    private var done: XCUIElement { app.navigationBars["Settings"].buttons["Done"].firstMatch }

    override func setUpWithError() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_HARDWARE_FIXTURE"] == "1")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let row = app.buttons["note.Tide.md"].firstMatch
        XCTAssertTrue(row.wait(for: \.isHittable, toEqual: true, timeout: 16))
        row.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 7))
        editor.tap()
        XCTAssertTrue(app.buttons["note.done"].firstMatch.waitForExistence(timeout: 6))
        XCTAssertEqual(editor.value as? String, "Tide pools")
    }

    func testFontAndPointSizeKeepMarkdownAndCaret() throws {
        editor.typeKey(.rightArrow, modifierFlags: .command)
        editor.typeKey(.leftArrow, modifierFlags: [])
        capture("Original editor")

        openSettings()
        let wasSystem = fonts.buttons["System"].isSelected
        let previous = try XCTUnwrap(stepper.value as? String)
        let increase = previous != "23 pt"
        choose(wasSystem ? "Serif" : "System", increase: increase)
        XCTAssertNotEqual(stepper.value as? String, previous)
        capture("Editor preview")
        closeSettings()
        XCTAssertEqual(editor.value as? String, "Tide pools")
        capture("Updated editor")
        editor.typeText("x")
        XCTAssertEqual(editor.value as? String, "Tide poolxs")
        app.typeKey("z", modifierFlags: .command)
        XCTAssertEqual(editor.value as? String, "Tide pools")

        openSettings()
        choose(wasSystem ? "System" : "Serif", increase: !increase)
        XCTAssertEqual(stepper.value as? String, previous)
        closeSettings()
    }

    func testFindHighlightSurvivesTypographyChange() throws {
        editor.typeKey("f", modifierFlags: .command)
        let query = app.textFields["note.find.query"].firstMatch
        XCTAssertTrue(query.wait(for: \.isHittable, toEqual: true, timeout: 5))
        query.typeText("pools")
        try checkHighlight("Initial Find result")
        openSettings(from: query)
        let wasSystem = fonts.buttons["System"].isSelected
        let font = fonts.buttons[wasSystem ? "Serif" : "System"].firstMatch
        font.tap()
        XCTAssertTrue(font.wait(for: \.isSelected, toEqual: true, timeout: 5))
        closeSettings()
        XCTAssertEqual(query.value as? String, "pools")
        XCTAssertEqual(editor.value as? String, "Tide pools")
        try checkHighlight("Restyled Find result")
        app.buttons["Close find"].firstMatch.tap()
        openSettings()
        fonts.buttons[wasSystem ? "System" : "Serif"].firstMatch.tap()
        closeSettings()
    }

    // Read the orange match from the actual editor. A match count alone stays correct
    // even if TextKit has replaced the background attributes during a typography change.
    private func checkHighlight(_ name: String) throws {
        capture(name)
        let source = try XCTUnwrap(editor.screenshot().image.cgImage)
        let width = Int(editor.frame.width)
        let height = Int(editor.frame.height)
        var rgba = [UInt8](repeating: 0, count: width * height * 4)
        try rgba.withUnsafeMutableBytes { pixels in
            let context = try XCTUnwrap(CGContext(
                data: pixels.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
            ))
            context.draw(source, in: CGRect(x: 0, y: 0, width: width, height: height))
        }
        let orange = stride(from: 0, to: rgba.count, by: 4).filter { offset in
            let green = Int(rgba[offset + 1])
            return Int(rgba[offset]) > green + 35 && green > Int(rgba[offset + 2]) + 35
        }
        XCTAssertGreaterThan(orange.count, 100, name)
    }

    private func openSettings(from field: XCUIElement? = nil) {
        (field ?? editor).typeKey(",", modifierFlags: .command)
        XCTAssertTrue(fonts.wait(for: \.isHittable, toEqual: true, timeout: 5))
        XCTAssertTrue(stepper.wait(for: \.isHittable, toEqual: true, timeout: 5))
    }

    private func choose(_ font: String, increase: Bool) {
        let button = fonts.buttons[font].firstMatch
        button.tap()
        XCTAssertTrue(button.wait(for: \.isSelected, toEqual: true, timeout: 5))
        stepper.buttons[increase ? "Increment" : "Decrement"].firstMatch.tap()
        let sample = app.descendants(matching: .any)["settings.editorSample"].firstMatch
        XCTAssertTrue(sample.waitForExistence(timeout: 5))
    }

    private func closeSettings() {
        done.tap()
        XCTAssertTrue(done.waitForNonExistence(timeout: 5))
    }

    private func capture(_ name: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }
}
