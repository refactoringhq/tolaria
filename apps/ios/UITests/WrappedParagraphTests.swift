import XCTest

@MainActor
final class WrappedParagraphTests: XCTestCase {
    let app = XCUIApplication()

    override func setUpWithError() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_WRAP_FIXTURE"] == "1")
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    }

    func testListAndQuoteInBothModes() throws {
        let field = try open("Wrap checklist")
        let original = try XCTUnwrap(field.value as? String)
        XCTAssertTrue(original.contains("12. Share"))
        capture("Styled paragraphs")
        try openMenuAction("note.reader.toggle")
        XCTAssertTrue(field.waitForNonExistence(timeout: 5))
        capture("Read paragraphs")
        try openMenuAction("note.reader.toggle")
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        XCTAssertEqual(field.value as? String, original)
        try openMenuAction("Open the raw editor")
        XCTAssertTrue(app.buttons["note.metadata"].firstMatch.waitForNonExistence(timeout: 5))
        XCTAssertEqual(field.value as? String, original)
        capture("Original Markdown")
        try openMenuAction("Return to the editor")
        XCTAssertTrue(app.buttons["note.metadata"].firstMatch.waitForExistence(timeout: 5))
        XCTAssertEqual(field.value as? String, original)
    }

    func testTypingAndUndoInWrappedText() throws {
        let field = try open("Wrap checklist")
        let original = try XCTUnwrap(field.value as? String)
        field.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 100, dy: 90)).tap()
        let undo = app.buttons["note.undo"].firstMatch
        XCTAssertTrue(undo.waitForExistence(timeout: 5))
        app.typeText("x")
        let changed = try XCTUnwrap(field.value as? String)
        XCTAssertEqual(changed.count, original.count + 1)
        XCTAssertTrue(changed.contains("\n  * Check"))
        capture("Editing a wrapped item")
        undo.tap()
        XCTAssertEqual(field.value as? String, original)
        app.buttons["note.done"].firstMatch.tap()
        capture("Undone")
    }

    func testWrappedNumberAlignsWithItsText() throws {
        try checkIndent()
    }

    func testWrappedNumberAtLargerTextSize() throws {
        app.launchArguments += ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryXXXL"]
        try checkIndent()
    }

    private func checkIndent() throws {
        let field = try open("Wrap highlight")
        capture("Highlighted text")
        // The highlight covers the words, excluding the list number and indentation.
        let starts = try highlightEdges(in: field.screenshot().image)
        XCTAssertGreaterThan(starts.count, 35, "The highlighted paragraph should wrap")
        let first = try XCTUnwrap(starts.prefix(8).min())
        let last = try XCTUnwrap(starts.suffix(8).min())
        XCTAssertEqual(first, last, accuracy: 3, "The last line should align with the first word")
    }

    private func highlightEdges(in image: UIImage) throws -> [Int] {
        let width = Int(image.size.width)
        let height = Int(image.size.height)
        let source = try XCTUnwrap(image.cgImage)
        var pixels = [UInt8](repeating: 0, count: width * height * 4)
        try pixels.withUnsafeMutableBytes { bytes in
            let context = try XCTUnwrap(CGContext(
                data: bytes.baseAddress, width: width, height: height, bitsPerComponent: 8,
                bytesPerRow: width * 4, space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
            ))
            context.draw(source, in: CGRect(x: 0, y: 0, width: width, height: height))
        }
        return (0..<height).compactMap { row in
            (0..<width).first { column in
                let index = 4 * (row * width + column)
                return Int(pixels[index + 1]) - Int(pixels[index + 2]) > 35
            }
        }
    }

    private func open(_ name: String) throws -> XCUIElement {
        app.launch()
        let row = app.buttons["note.\(name).md"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 20))
        row.tap()
        let field = app.textViews["note-text"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 8))
        return field
    }

    private func openMenuAction(_ action: String) throws {
        app.buttons["note.more"].firstMatch.tap()
        let match = NSPredicate(format: "identifier == %@ OR label == %@", action, action)
        let buttons = app.buttons.matching(match)
        XCTAssertTrue(buttons.firstMatch.waitForExistence(timeout: 5))
        let visible = try XCTUnwrap(buttons.allElementsBoundByIndex.first(where: { $0.isHittable }))
        visible.tap()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
