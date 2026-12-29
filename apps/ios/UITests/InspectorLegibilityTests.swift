import XCTest

@MainActor
final class InspectorLegibilityTests: XCTestCase {
    private let app = XCUIApplication()
    private var expectedName = ""
    private var phone: Bool { UIDevice.current.userInterfaceIdiom == .phone }
    private var filename: XCUIElement { app.buttons["inspector.filename"].firstMatch }

    func testLargestTextKeepsFilenameReadableAndEditable() throws {
        try openProperties(size: "UICTContentSizeCategoryAccessibilityXXXL")
        XCTAssertGreaterThanOrEqual(expectedName.count, 20)
        capture("Largest Properties")
        let close = app.buttons["inspector.close"].firstMatch
        if phone {
            XCTAssertLessThan(close.frame.midY, app.frame.height / 3, "Start with room for the larger rows")
        }
        revealFilename()
        capture("Largest filename")
        let value = try XCTUnwrap(filename.value as? String)
        XCTAssertEqual(value, expectedName)
        let traits = UITraitCollection(preferredContentSizeCategory: .accessibilityExtraExtraExtraLarge)
        let font = UIFont.preferredFont(forTextStyle: .body, compatibleWith: traits)
        let bounds = (value as NSString).boundingRect(
            with: CGSize(width: filename.frame.width, height: .greatestFiniteMagnitude),
            options: .usesLineFragmentOrigin, attributes: [.font: font], context: nil
        )
        XCTAssertGreaterThanOrEqual(filename.frame.height, bounds.height + font.lineHeight - 1,
                                    "Leave room for the label and every line of the filename")
        filename.tap()
        let field = app.textFields["file.name"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        capture("Large rename form")
        app.buttons["Cancel"].firstMatch.tap()
        XCTAssertTrue(filename.waitForExistence(timeout: 6))
        XCTAssertEqual(filename.value as? String, value)
    }

    func testStandardPropertiesStillAllowResizingAndFolderSelection() throws {
        try openProperties(size: "UICTContentSizeCategoryL")
        capture("Standard Properties")
        let resize = app.buttons["inspector.resize"].firstMatch
        if phone {
            let close = app.buttons["inspector.close"].firstMatch
            XCTAssertGreaterThan(close.frame.midY, app.frame.height / 3)
            resize.tap()
            XCTAssertTrue(close.wait(for: \.isHittable, toEqual: true, timeout: 4))
        }
        let folder = app.buttons["inspector.folder"].firstMatch
        XCTAssertTrue(folder.waitForExistence(timeout: 5))
        folder.tap()
        let root = app.buttons["move.destination."].firstMatch
        XCTAssertTrue(root.waitForExistence(timeout: 6))
        capture("Select folder")
        folder.tap()
        XCTAssertTrue(root.waitForNonExistence(timeout: 5))
        XCTAssertEqual(filename.value as? String, expectedName)
        capture("Overview restored")
    }

    func testLargestTextShowsCurrentPropertyKindAndOpensChoices() throws {
        try openProperties(size: "UICTContentSizeCategoryAccessibilityXXXL")
        let add = app.buttons["inspector.add"].firstMatch
        if phone {
            let form = app.collectionViews.containing(.button, identifier: "inspector.type").firstMatch
            for _ in 0..<4 {
                if add.isHittable { break }
                form.swipeUp(velocity: .slow)
            }
        }
        XCTAssertTrue(add.wait(for: \.isHittable, toEqual: true, timeout: 5))
        capture("Add at largest size")
        add.tap()
        let picker = app.buttons["inspector.kind"].firstMatch
        XCTAssertTrue(picker.wait(for: \.isHittable, toEqual: true, timeout: 5))
        capture("Property kind")
        XCTAssertEqual(picker.label, "Value type")
        XCTAssertEqual(picker.value as? String, "Text")
        picker.tap()
        let boolean = app.buttons["Boolean"].firstMatch
        XCTAssertTrue(boolean.waitForExistence(timeout: 5))
        capture("Available kinds")
        boolean.tap()
        XCTAssertTrue(app.switches["Value"].firstMatch.waitForExistence(timeout: 5))
        capture("Boolean kind")
        XCTAssertEqual(picker.value as? String, "Boolean")
        app.buttons["Cancel"].firstMatch.tap()
        XCTAssertTrue(picker.waitForNonExistence(timeout: 5))
    }

    private func openProperties(size: String) throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_LIBRARY_AUDIT"] == "1",
                          "Requires an Inbox with a multiword filename and a folder")
        XCUIDevice.shared.orientation = phone ? .portrait : .landscapeLeft
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US",
                               "-UIPreferredContentSizeCategoryName", size]
        app.launch()
        let notes = NSPredicate(format: "identifier BEGINSWITH 'note.' AND identifier ENDSWITH '.md'")
        let note = app.buttons.matching(notes).firstMatch
        XCTAssertTrue(note.wait(for: \.isHittable, toEqual: true, timeout: 15))
        expectedName = (String(note.identifier.dropFirst("note.".count)) as NSString).lastPathComponent
        note.tap()
        let properties = app.buttons["note.properties"].firstMatch
        XCTAssertTrue(properties.wait(for: \.isHittable, toEqual: true, timeout: 8))
        properties.tap()
        XCTAssertTrue(app.buttons["inspector.type"].firstMatch.waitForExistence(timeout: 6))
    }

    private func revealFilename() {
        let list = app.collectionViews.containing(.button, identifier: "inspector.type").firstMatch
        for _ in 0..<4 {
            if filename.isHittable { return }
            list.swipeUp(velocity: .slow)
        }
        XCTAssertTrue(filename.isHittable)
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
