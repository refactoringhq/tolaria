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

    // Record this stationary viewport with Reduce Motion both on and off.
    // Avoid mixing the system rotation animation with the two zoom changes.
    func testDoubleTapZoomsAtTheTappedPointAndReturnsToFit() throws {
        try open("Buoys.png")
        XCTAssertTrue(image.waitForExistence(timeout: 6))
        XCTAssertTrue(viewport.waitForExistence(timeout: 4))
        checkFit()
        capture("Original fit")
        image.coordinate(withNormalizedOffset: CGVector(dx: 0.65, dy: 0.5)).doubleTap()
        XCTAssertEqual(magnification, 2.5, accuracy: 0.02)
        XCTAssertEqual(centerFraction, 0.65, accuracy: 0.02)
        capture("Zoomed at right marker")
        viewport.doubleTap()
        checkFit()
        capture("Returned to fit")
    }

    func testImageActionsTrackBothTheZoomButtonAndGesture() throws {
        try open("Buoys.png")
        let zoom = app.buttons["file.image.zoom"].firstMatch
        let caption = app.staticTexts["file.image.path"].firstMatch
        XCTAssertTrue(zoom.wait(for: \.label, toEqual: "Zoom to 200%", timeout: 6))
        XCTAssertTrue(caption.label.contains("Buoys.png") && caption.label.contains("Read only"))
        XCTAssertTrue(app.buttons["file.share"].firstMatch.isHittable)
        zoom.tap()
        XCTAssertTrue(zoom.wait(for: \.label, toEqual: "Fit to window", timeout: 4))
        XCTAssertEqual(magnification, 2, accuracy: 0.02)
        XCTAssertEqual(centerFraction, 0.5, accuracy: 0.02)
        capture("Image at twice fitted size")
        viewport.doubleTap()
        XCTAssertTrue(zoom.wait(for: \.label, toEqual: "Zoom to 200%", timeout: 4))
        checkFit()
        viewport.doubleTap()
        tap("file.image.zoom")
        checkFit()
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

    func testSheetUsesOnlyLiteralSource() throws {
        try checkSheet("Soundings", key: "_display")
    }

    func testLegacySheetUsesOnlyLiteralSource() throws {
        try checkSheet("Lowwater", key: "_format")
    }

    private func checkSheet(_ title: String, key: String) throws {
        try open(title + ".md")
        let editor = app.textViews["note-text"].firstMatch
        let expected = "---\n\(key): sheet\ntitle: \(title)\n---\nPlace,Depth\nBay,12\nPier,8\nTotal,=SUM(B2:B3)\n"
        for pass in 1...2 {
            let toggle = app.buttons["sheet.source"].firstMatch
            XCTAssertTrue(toggle.waitForExistence(timeout: 7))
            XCTAssertTrue(toggle.isHittable)
            XCTAssertFalse(editor.exists)
            XCTAssertFalse(app.buttons["note.reader.toggle"].firstMatch.exists)
            capture("\(title) sheet preview \(pass)")
            toggle.tap()
            XCTAssertTrue(editor.waitForExistence(timeout: 5))
            XCTAssertEqual(editor.value as? String, expected)
            capture("\(title) raw source \(pass)")
            let label = "Return to the editor"
            if !app.buttons[label].firstMatch.exists { tap("note.more") }
            tap(label)
        }
        XCTAssertTrue(app.buttons["sheet.source"].firstMatch.waitForExistence(timeout: 5))
    }

    func testScrollToSecondPDFPage() throws {
        try open("Channel.pdf")
        let view = app.descendants(matching: .any)["file.pdf"].firstMatch
        XCTAssertTrue(view.waitForExistence(timeout: 7))
        expectPDFPage(1)
        capture("First blue page")
        let first = pageColor(in: view)
        XCTAssertGreaterThan(Int(first.blue) - Int(first.red), 100)
        view.swipeUp()
        expectPDFPage(2)
        capture("Second orange page")
        let second = pageColor(in: view)
        XCTAssertGreaterThan(Int(second.red) - Int(second.blue), 100)
    }

    func testPDFNavigationStopsAtEachEndAndMissingTextLeavesThePageAlone() throws {
        try open("Channel.pdf")
        expectPDFPage(1)
        tap("file.pdf.next")
        expectPDFPage(2)
        searchPDF("unlikelysubstring")
        let empty = app.staticTexts["file.pdf.noMatches"].firstMatch
        XCTAssertTrue(empty.waitForExistence(timeout: 8))
        XCTAssertEqual(empty.label, "No matches")
        expectPDFPage(2)
        capture("No matching PDF text")
        tap("file.pdf.clear")
        XCTAssertTrue(empty.waitForNonExistence(timeout: 5))
        tap("file.pdf.previous")
        expectPDFPage(1)
    }

    func testExportedPDFSearchWrapsAndLeavesTheNoteUnchanged() throws {
        app.launch()
        tap("library.compose", timeout: 15)
        let note = app.textViews["note-text"].firstMatch
        XCTAssertTrue(note.waitForExistence(timeout: 8))
        note.typeText("Harbor\n\n" + String(repeating: "A\n", count: 42) + "Harbor")
        tap("note.done")
        let original = try XCTUnwrap(note.value as? String)
        tap("note.more")
        app.tapEditorMenuItem("Share")
        app.tapEditorMenuItem("Export note as PDF")
        expectPDFPage(1)
        searchPDF("harbor")
        expectPDFPage(2)
        capture("Next match in exported PDF")
        tap("file.pdf.findNext")
        expectPDFPage(1)
        XCTAssertTrue(app.buttons["file.share"].firstMatch.exists)
        XCTAssertFalse(app.buttons["file.edit"].firstMatch.exists)
        tap("Done")
        XCTAssertTrue(note.wait(for: \.isHittable, toEqual: true, timeout: 5))
        XCTAssertEqual(note.value as? String, original)
    }

    private func searchPDF(_ text: String) {
        let field = app.textFields["file.pdf.query"].firstMatch
        XCTAssertTrue(field.wait(for: \.isHittable, toEqual: true, timeout: 5))
        field.tap()
        field.typeText(text + "\n")
    }

    private func expectPDFPage(_ index: Int) {
        let label = app.staticTexts["file.pdf.page"].firstMatch
        XCTAssertTrue(label.wait(for: \.label, toEqual: "\(index) of 2", timeout: 8))
        XCTAssertEqual(app.buttons["file.pdf.previous"].firstMatch.isEnabled, index > 1)
        XCTAssertEqual(app.buttons["file.pdf.next"].firstMatch.isEnabled, index < 2)
    }

    // Only sample the two solid-color pages in the disposable fixture.
    private func pageColor(in view: XCUIElement) -> (red: UInt8, blue: UInt8) {
        let screenshot = view.screenshot().image.cgImage
        let center = CGRect(x: (screenshot?.width ?? 0) / 2, y: (screenshot?.height ?? 0) / 2, width: 1, height: 1)
        var rgba = [UInt8](repeating: 0, count: 4)
        rgba.withUnsafeMutableBytes { pixels in
            guard let page = screenshot?.cropping(to: center), let context = CGContext(
                data: pixels.baseAddress, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
            ) else { return XCTFail("Could not check the visible page") }
            context.draw(page, in: CGRect(x: 0, y: 0, width: 1, height: 1))
        }
        return (rgba[0], rgba[2])
    }

    func testUnreadablePDFStillOffersOpenIn() throws {
        try checkUnavailable("Incomplete.pdf")
    }

    func testBinaryWithTextSuffixHasNoEditAction() throws {
        try checkUnavailable("Sonar.txt")
    }

    private func checkUnavailable(_ name: String) throws {
        try open(name)
        let preview = app.descendants(matching: .any)["file.unavailable"].firstMatch
        XCTAssertTrue(preview.waitForExistence(timeout: 7))
        capture(name + " fallback")
        tap("file.actions")
        XCTAssertTrue(app.buttons["file.openIn"].firstMatch.waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["file.edit"].firstMatch.exists)
        capture(name + " file actions")
    }

    func testLiteralFilePreservesMarkdownAndLeadingDashesAfterRelaunch() throws {
        let baseline = "---\ntype: Sample\n---\n**Tide** ==1== [[pier]]\n"
        let addition = "# Chart | *depth*"
        let editor = try openLiteral()
        let current = try XCTUnwrap(editor.value as? String)
        try XCTSkipUnless(current == baseline || current == baseline + addition, "Needs the disposable text fixture")
        let updated = current == baseline ? baseline + addition : baseline
        // Switch XCTest from typing the search query to hardware events before Select All.
        editor.typeKey(.rightArrow, modifierFlags: [])
        editor.typeKey("a", modifierFlags: .command)
        editor.typeText(updated)
        XCTAssertEqual(editor.value as? String, updated)
        capture("Literal file before saving")
        tap("file.save")
        XCTAssertTrue(editor.waitForNonExistence(timeout: 6))
        app.terminate()
        let reopened = try openLiteral()
        XCTAssertEqual(reopened.value as? String, updated)
        capture("Literal file after relaunch")
    }

    func testDiscardingLiteralChangesLeavesMDXIntact() throws {
        let expected = "# At sea\n\n<Sounding depth={8} />\n"
        let editor = try openLiteral("Offshore.mdx")
        try XCTSkipUnless(editor.value as? String == expected, "Requires the disposable MDX fixture")
        XCTAssertFalse(app.buttons["note.reader.toggle"].firstMatch.exists)
        editor.typeText("Unsaved")
        let updated = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(updated.contains("Unsaved"))
        tap("Cancel")
        XCTAssertTrue(app.buttons["Discard"].firstMatch.waitForExistence(timeout: 5))
        capture("Confirm discard of literal changes")
        tap("Discard")
        XCTAssertTrue(editor.waitForNonExistence(timeout: 6))
        app.terminate()
        let reopened = try openLiteral("Offshore.mdx")
        XCTAssertEqual(reopened.value as? String, expected)
        capture("Original MDX after relaunch")
    }
}

extension FilePreviewTests {
    func testBackgroundSavePreservesLiteralEditorAndCaret() throws {
        let editor = try openLiteral("Survey.txt")
        let original = "---\n# Tide log\n**North**\n"
        let current = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue([original, original + "Depth 12.5m", original + "Depth 12.8m"].contains(current))
        let fraction = current.hasSuffix("12.5m") ? ".8" : ".5"
        editor.typeKey(.rightArrow, modifierFlags: [])
        editor.typeKey("a", modifierFlags: .command)
        editor.typeText(original + "Depth m")
        editor.typeKey(.leftArrow, modifierFlags: [])
        capture("Caret before switching apps")
        resumeLiteral(editor, capture: "After first background save")
        XCTAssertEqual(editor.value as? String, original + "Depth m")
        editor.typeText("12")
        XCTAssertEqual(editor.value as? String, original + "Depth 12m")
        resumeLiteral(editor, capture: "After second background save")
        editor.typeText(fraction)
        let final = original + "Depth 12" + fraction + "m"
        XCTAssertEqual(editor.value as? String, final)
        capture("Continued editing at the same caret")
        tap("file.save")
        XCTAssertTrue(editor.waitForNonExistence(timeout: 6))
        app.terminate()
        let reopened = try openLiteral("Survey.txt")
        XCTAssertEqual(reopened.value as? String, final)
        capture("Final text after relaunch")
    }

    private func resumeLiteral(_ editor: XCUIElement, capture name: String, dirty: Bool = false) {
        XCUIDevice.shared.press(.home)
        XCTAssertTrue(app.wait(for: .runningBackground, timeout: 6) || app.state == .runningBackgroundSuspended)
        app.activate()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 6))
        let editing = editor.wait(for: \.isHittable, toEqual: true, timeout: 5)
        capture(name)
        XCTAssertTrue(editing)
        XCTAssertTrue(app.buttons["Cancel"].firstMatch.wait(for: \.isEnabled, toEqual: true, timeout: 5))
        let save = app.buttons["file.save"].firstMatch
        XCTAssertTrue(save.exists)
        XCTAssertEqual(save.isEnabled, dirty)
    }

    func testDiscardAfterConcurrentChangeReloadsPreviewAndNextEdit() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_FILE_CONFLICT"] == "1",
                          "Requires the external writer described in Verification.md")
        let editor = try openLiteral("Gauge.txt")
        XCTAssertEqual(editor.value as? String, "Tide at noon")
        editor.typeText(" locally")
        let draft = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(draft.contains("locally"))
        capture("Local text before save")
        tap("file.save")
        let failure = app.staticTexts["Could not save local changes. Retry saving before switching or syncing vaults."]
        XCTAssertTrue(failure.firstMatch.waitForExistence(timeout: 5))
        XCTAssertEqual(editor.value as? String, draft)
        capture("Local draft retained after conflict")
        resumeLiteral(editor, capture: "Conflicting draft after app switch", dirty: true)
        XCTAssertTrue(failure.firstMatch.exists)
        XCTAssertEqual(editor.value as? String, draft)
        tap("Cancel")
        tap("Discard")
        XCTAssertTrue(editor.waitForNonExistence(timeout: 5))
        let latest = "Tide at sunset"
        let updated = app.staticTexts[latest].firstMatch.waitForExistence(timeout: 5)
        capture("Preview after discard")
        XCTAssertTrue(updated)
        let reopened = editPreview()
        XCTAssertEqual(reopened.value as? String, latest)
        capture("Editing the external revision")
    }

    private func openLiteral(_ filename: String = "Logbook.txt") throws -> XCUIElement {
        try open(filename)
        return editPreview()
    }

    private func editPreview() -> XCUIElement {
        tap("file.actions")
        tap("file.edit")
        let editor = app.textViews["file.editor"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 5))
        return editor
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
