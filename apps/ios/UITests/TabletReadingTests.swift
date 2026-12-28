import XCTest

@MainActor
final class TabletReadingTests: XCTestCase {
    let app = XCUIApplication()
    private var editor: XCUIElement { app.textViews["note-text"].firstMatch }
    private var toggle: XCUIElement { app.buttons["tablet.toggleList"].firstMatch }
    private let device = XCUIDevice.shared

    override func setUpWithError() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad)
        continueAfterFailure = false
        if app.state != .notRunning { app.terminate() }
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    }

    func testReadingPositionFollowsTextAcrossRotation() throws {
        let previous = device.orientation
        defer { device.orientation = previous }
        let marker = try openSurvey()
        device.orientation = .landscapeLeft
        verify(marker, "Landscape")
        device.orientation = .portrait
        verify(marker, "Back in portrait")
        device.orientation = .landscapeRight
        verify(marker, "Opposite landscape")
        device.orientation = .portrait
        verify(marker, "Portrait after two turns")
    }

    func testFoldingTheListKeepsTheSameParagraphInView() throws {
        let previous = device.orientation
        defer { device.orientation = previous }
        let marker = try openSurvey()
        let width = editor.frame.width
        toggle.tap()
        XCTAssertGreaterThan(editor.frame.width, width + 140)
        verify(marker, "Full width")
        toggle.tap()
        // XCTest can return from tap while the last few frames of the pane animation are still running.
        XCTAssertTrue(editor.wait(for: \.frame.size.width, toEqual: width, timeout: 3))
        verify(marker, "List restored")
    }

    func testReadModeKeepsTheSameParagraphWhileResizing() throws {
        let previous = device.orientation
        defer { device.orientation = previous }
        let marker = try openSurvey(reading: true)
        toggle.tap()
        verify(marker, "Read at full width")
        toggle.tap()
        verify(marker, "Read beside list")
        device.orientation = .landscapeLeft
        verify(marker, "Read in landscape")
        device.orientation = .portrait
        verify(marker, "Read in portrait")
        marker.viewport.swipeUp(velocity: .slow)
        let next = try passage(in: marker.viewport, reading: true)
        XCTAssertNotEqual(marker.identifier, next.identifier)
        toggle.tap()
        verify(next, "Widened after scrolling")
        toggle.tap()
        verify(next, "New passage restored")
    }

    func testReadingPositionSurvivesSplitViewAndFullScreen() throws {
        if #available(iOS 26, *) { throw XCTSkip("Requires the iPadOS Split View menu") }
        let marker = try openSurvey(swipes: 4)
        app.pairWithCalendar()
        defer { app.restoreFullWindow() }
        verify(marker, "Passage beside Calendar")
        app.restoreFullWindow()
        verify(marker, "Passage after going full screen")
    }

    func testDividerDragPreservesLaterPassages() throws {
        try checkDrag(reading: true)
    }

    func testDividerDragPreservesEditorPosition() throws {
        try checkDrag(reading: false)
    }

    private func checkDrag(reading: Bool) throws {
        let previous = device.orientation
        defer { device.orientation = previous }
        let marker = try openSurvey(reading: reading, swipes: 4)
        let width = marker.viewport.frame.width
        dragDivider(to: 40)
        XCTAssertGreaterThan(marker.viewport.frame.width, width + 140)
        verify(marker, "After dragging the list closed")
        dragDivider(to: 340)
        XCTAssertEqual(marker.viewport.frame.width, width, accuracy: 3)
        verify(marker, "After dragging the list open")
    }

    private func dragDivider(to destination: CGFloat) {
        let handle = app.descendants(matching: .any)["tablet.divider"].firstMatch
        XCTAssertTrue(handle.waitForExistence(timeout: 4))
        let center = handle.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        let end = app.coordinate(withNormalizedOffset: CGVector(dx: destination / app.frame.width, dy: 0.5))
        center.press(forDuration: 0.08, thenDragTo: end, withVelocity: 550, thenHoldForDuration: 0.32)
    }

    private struct Marker {
        let viewport: XCUIElement
        let identifier: String
        let following: String
        let spacing: CGFloat
        let width: CGFloat
        let offset: CGFloat
    }

    private func selectSurvey() throws {
        device.orientation = .portrait
        app.launch()
        let recent = app.buttons["note.Coastal survey.md"].firstMatch
        if recent.waitForExistence(timeout: 5), recent.isHittable {
            recent.tap()
        } else {
            try findSurvey()
        }
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
    }

    private func findSurvey() throws {
        let search = app.buttons["library.search"].firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 12))
        search.tap()
        let field = app.searchFields["Search notes"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.typeText("Coastal survey")
        let predicate = NSPredicate(format: "label CONTAINS %@ AND NOT (identifier BEGINSWITH 'note.')",
                                    "Coastal survey.md")
        let row = app.buttons.matching(predicate).firstMatch
        try XCTSkipUnless(row.waitForExistence(timeout: 5), "Requires the Coastal survey fixture in a disposable vault")
        row.tap()
    }

    private func openSurvey(reading: Bool = false, swipes: Int = 2) throws -> Marker {
        try selectSurvey()
        if reading {
            app.buttons["note.more"].firstMatch.tap()
            app.buttons["note.reader.toggle"].firstMatch.tap()
        }
        let viewport = reading ? app.scrollViews["note.reader"].firstMatch : editor
        XCTAssertTrue(viewport.waitForExistence(timeout: 7))
        for _ in 0..<swipes { viewport.swipeUp(velocity: .slow) }
        return try passage(in: viewport, reading: reading)
    }

    private func passage(in viewport: XCUIElement, reading: Bool) throws -> Marker {
        let prefix = reading ? "note.reader.task." : "note.task."
        let buttons = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@", prefix))
        let top = viewport.frame.minY
        let markers = buttons.allElementsBoundByIndex.map { ($0, $0.frame.minY) }
            .filter { $0.1 >= top }
            .sorted { $0.1 < $1.1 }
        let (marker, first) = try XCTUnwrap(markers.first)
        let (following, second) = try XCTUnwrap(markers.dropFirst().first)
        let offset = first - top
        print("Original", marker.label, marker.identifier, offset, second - first, viewport.frame)
        XCTAssertLessThan(offset, second - first + 3)
        XCTAssertNotEqual(marker.label, "Station 1")
        capture("Original " + marker.label)
        return Marker(viewport: viewport, identifier: marker.identifier, following: following.identifier,
                      spacing: second - first, width: viewport.frame.width, offset: offset)
    }

    private func verify(_ marker: Marker, _ stage: String) {
        let task = app.buttons[marker.identifier].firstMatch
        let found = task.waitForExistence(timeout: 4)
        capture(stage)
        XCTAssertTrue(found, stage)
        let offset = task.frame.minY - marker.viewport.frame.minY
        let spacing = app.buttons[marker.following].firstMatch.frame.minY - task.frame.minY
        print(stage, task.label, task.identifier, offset, spacing, marker.viewport.frame)
        // Each station has identical text. A wider column may shorten the preceding
        // paragraph by at most the measured contraction of one station interval.
        let wider = marker.viewport.frame.width > marker.width + 3
        if wider {
            XCTAssertGreaterThan(spacing, marker.spacing / 2, stage)
        } else {
            XCTAssertEqual(spacing, marker.spacing, accuracy: 3, stage)
        }
        let contraction = wider ? max(0, marker.spacing - spacing) : 0
        XCTAssertGreaterThanOrEqual(offset, max(0, marker.offset - contraction) - 3, stage)
        XCTAssertLessThanOrEqual(offset, marker.offset + 3, stage)
        XCTAssertFalse(app.buttons["note.done"].firstMatch.exists)
        XCTAssertEqual(app.buttons["editor-filename-action"].firstMatch.label, "Coastal survey.md")
    }

    private func capture(_ label: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = label
        shot.lifetime = .keepAlways
        add(shot)
    }
}
