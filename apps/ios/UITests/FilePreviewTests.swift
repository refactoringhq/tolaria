import XCTest

/// Use the isolated preview fixtures described in Parity/Verification.md.
@MainActor
final class FilePreviewTests: XCTestCase {
    let app = XCUIApplication()
    private var image: XCUIElement { app.images["Buoys.png"].firstMatch }
    private var viewport: XCUIElement { app.scrollViews["file.image"].firstMatch }

    override func setUpWithError() throws {
        continueAfterFailure = false
        XCUIDevice.shared.orientation = .portrait
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    }

    override func tearDownWithError() throws {
        app.terminate()
        XCUIDevice.shared.orientation = .portrait
    }

    func testMagnificationSurvivesRotation() throws {
        try open("Buoys.png")
        XCTAssertTrue(image.waitForExistence(timeout: 6))
        XCTAssertTrue(viewport.waitForExistence(timeout: 4))
        checkFit()
        capture("Fitted picture")
        image.coordinate(withNormalizedOffset: CGVector(dx: 0.35, dy: 0.5)).doubleTap()
        capture("Zoomed picture")
        let fraction = centerFraction
        let scale = magnification
        XCTAssertEqual(fraction, 0.35, accuracy: 0.02)
        XCTAssertGreaterThan(scale, 2)
        rotate(to: .landscapeLeft)
        capture("Zoomed landscape")
        XCTAssertEqual(magnification, scale, accuracy: 0.02)
        XCTAssertEqual(centerFraction, fraction, accuracy: 0.02)
        viewport.doubleTap()
        checkFit()
        capture("Fitted landscape")
        rotate(to: .portrait)
        checkFit()
    }

    private func rotate(to orientation: UIDeviceOrientation) {
        XCUIDevice.shared.orientation = orientation
        let ratio = NSPredicate { object, _ in
            guard let app = object as? XCUIApplication else { return false }
            return (app.frame.width > app.frame.height) == orientation.isLandscape
        }
        let ready = XCTNSPredicateExpectation(predicate: ratio, object: app)
        XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 5), .completed)
        XCTAssertTrue(viewport.isHittable)
    }

    private var centerFraction: CGFloat {
        let photo = image.frame
        return (viewport.frame.midX - photo.minX) / photo.width
    }

    private var magnification: CGFloat {
        let area = viewport.frame
        return image.frame.width / min(area.width, area.height * 2)
    }

    private func checkFit() {
        let area = viewport.frame
        let photo = image.frame
        XCTAssertGreaterThan(area.width, 150)
        XCTAssertEqual(photo.width, min(area.width, area.height * 2), accuracy: 2)
        XCTAssertEqual(photo.height, photo.width / 2, accuracy: 2)
        XCTAssertEqual(area.midX, photo.midX, accuracy: 2)
        XCTAssertEqual(area.midY, photo.midY, accuracy: 2)
    }

    private func open(_ name: String) throws {
        app.launch()
        tap("library.search", timeout: 15)
        let field = app.searchFields["Search notes"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        field.typeText(name)
        let match = NSPredicate(format: "label CONTAINS %@ AND NOT (identifier BEGINSWITH 'note.')", name)
        let row = app.buttons.matching(match).firstMatch
        try XCTSkipUnless(row.waitForExistence(timeout: 5), "Requires the disposable preview fixture " + name)
        row.tap()
    }

    private func tap(_ name: String, timeout: TimeInterval = 5) {
        let predicate = NSPredicate(format: "identifier == %@ OR label == %@", name, name)
        let control = app.buttons.matching(predicate).firstMatch
        XCTAssertTrue(control.waitForExistence(timeout: timeout), name)
        control.tap()
    }

    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
