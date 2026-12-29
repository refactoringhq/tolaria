import XCTest

@MainActor
final class LibraryAccessibilityTests: XCTestCase {
    // The audit covers the entire window. On iPad the adjacent editor needs a separate fixture.
    func testInboxWithPreviewsAndSearchPassesTheSystemAudit() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .phone)
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_LIBRARY_AUDIT"] == "1",
                          "Requires a populated Inbox with note previews and timestamps")
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let notes = NSPredicate(format: "identifier BEGINSWITH 'note.' AND identifier ENDSWITH '.md'")
        let rows = app.buttons.matching(notes)
        XCTAssertTrue(rows.firstMatch.wait(for: \.isHittable, toEqual: true, timeout: 20))
        XCTAssertTrue(app.buttons["library.search"].firstMatch.isHittable)
        XCTAssertTrue(app.buttons["library.compose"].firstMatch.isHittable)
        XCTAssertTrue(app.buttons["library.more"].firstMatch.isHittable)
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "Inbox audit"
        shot.lifetime = .keepAlways
        add(shot)
        try app.performAccessibilityAudit()
    }

    func testCloseUsesTheSquarePhosphorCross() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_LIBRARY_AUDIT"] == "1")
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US",
                               "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryL"]
        app.launch()
        let notes = NSPredicate(format: "identifier BEGINSWITH 'note.' AND identifier ENDSWITH '.md'")
        let row = app.buttons.matching(notes).firstMatch
        XCTAssertTrue(row.wait(for: \.isHittable, toEqual: true, timeout: 20))
        row.tap()
        let properties = app.buttons["note.properties"].firstMatch
        XCTAssertTrue(properties.wait(for: \.isHittable, toEqual: true, timeout: 8))
        properties.tap()
        let close = app.buttons["inspector.close"].firstMatch
        XCTAssertTrue(close.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCTAssertFalse(close.label.isEmpty)
        let shot = close.screenshot()
        let attachment = XCTAttachment(screenshot: shot)
        attachment.name = "Close symbol"
        attachment.lifetime = .keepAlways
        add(attachment)
        let bounds = try accentBounds(shot.image, points: close.frame.width)
        XCTAssertGreaterThanOrEqual(min(bounds.width, bounds.height), 12, "The cross should span both diagonals")
        XCTAssertEqual(bounds.width, bounds.height, accuracy: 1)
        close.tap()
        XCTAssertTrue(close.waitForNonExistence(timeout: 5))
    }

    private func accentBounds(_ image: UIImage, points: CGFloat) throws -> CGRect {
        let source = try XCTUnwrap(image.cgImage)
        let width = source.width
        let height = source.height
        var rgba = [UInt8](repeating: 0, count: width * height * 4)
        try rgba.withUnsafeMutableBytes { pixels in
            let context = try XCTUnwrap(CGContext(
                data: pixels.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
            ))
            context.draw(source, in: CGRect(x: 0, y: 0, width: width, height: height))
        }
        var bounds = CGRect.null
        for index in 0..<(width * height) {
            let blue = Int(rgba[index * 4 + 2])
            if blue > Int(rgba[index * 4]) + 120 && blue > Int(rgba[index * 4 + 1]) + 45 {
                bounds = bounds.union(CGRect(x: index % width, y: index / width, width: 1, height: 1))
            }
        }
        let step = points / CGFloat(width)
        return bounds.applying(CGAffineTransform(scaleX: step, y: step))
    }
}
