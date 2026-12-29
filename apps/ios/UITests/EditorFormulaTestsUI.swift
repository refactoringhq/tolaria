import XCTest

@MainActor
final class EditorFormulaTestsUI: XCTestCase {
    func testTypesetEditAndReopen() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let create = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(create.wait(for: \.isHittable, toEqual: true, timeout: 20))
        create.tap()
        let input = app.textViews["note-text"].firstMatch
        XCTAssertTrue(input.waitForExistence(timeout: 8))
        let title = "Energy " + String(UUID().uuidString.prefix(6))
        input.typeText(title + "\n\nWork is $x^2$ today.\nThe model is $y^2$.")
        capture("Equation input")
        let first = app.buttons["note.formula.0"].firstMatch
        let second = app.buttons["note.formula.1"].firstMatch
        XCTAssertTrue(first.wait(for: \.isHittable, toEqual: true, timeout: 15))
        XCTAssertTrue(second.wait(for: \.isHittable, toEqual: true, timeout: 15))
        XCTAssertEqual(first.label, "x^2")
        XCTAssertEqual(second.label, "y^2")
        capture("Typeset in the editor")
        first.tap()
        XCTAssertTrue(first.waitForNonExistence(timeout: 4))
        capture("Editing LaTeX")
        input.typeText("b^3")
        let edited = "Work is $b^3$ today.\nThe model is $y^2$."
        XCTAssertTrue((input.value as? String)?.contains(edited) == true)
        let done = app.buttons["note.done"].firstMatch
        done.tap()
        XCTAssertTrue(first.waitForExistence(timeout: 15))
        XCTAssertEqual(first.label, "b^3")
        capture("Edited equation")
        try open("Open the raw editor", in: app)
        XCTAssertTrue(first.waitForNonExistence(timeout: 5))
        XCTAssertTrue((input.value as? String)?.contains(edited) == true)
        capture("Raw Markdown")
        try open("Return to the editor", in: app)
        XCTAssertTrue(first.waitForExistence(timeout: 15))
        app.terminate()
        app.launch()
        let row = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 15))
        row.tap()
        XCTAssertTrue(input.waitForExistence(timeout: 6))
        XCTAssertTrue((input.value as? String)?.contains(edited) == true)
        XCTAssertTrue(first.waitForExistence(timeout: 15))
        capture("After reopening")
    }

    func testInvalidFormulaStaysLiteralAndUndoPreservesDelimiters() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let create = app.buttons["library.compose"].firstMatch
        XCTAssertTrue(create.wait(for: \.isHittable, toEqual: true, timeout: 20))
        create.tap()
        let input = app.textViews["note-text"].firstMatch
        XCTAssertTrue(input.waitForExistence(timeout: 8))
        let display = "$$\n\\frac{x}{y}\n$$\n\nAfter the formula"
        input.typeText("Equations\n\n$\\invalidMacro{a}$\n\nArea $x^2$ and $x^2$.\n\n" + display)
        let first = app.buttons["note.formula.1"].firstMatch
        let last = app.buttons["note.formula.3"].firstMatch
        let rendered = last.waitForExistence(timeout: 20)
        capture("Full equation layout")
        XCTAssertTrue(rendered)
        XCTAssertFalse(app.buttons["note.formula.0"].firstMatch.exists)
        XCTAssertEqual(last.label, #"\frac{x}{y}"#)
        XCTAssertEqual(first.label, "x^2")
        capture("Fallback and repeated formulas")
        first.tap()
        input.typeText("q")
        XCTAssertTrue((input.value as? String)?.contains("Area $q$ and $x^2$.") == true)
        app.buttons["note.undo"].firstMatch.tap()
        XCTAssertTrue((input.value as? String)?.contains("Area $x^2$ and $x^2$.") == true)
        app.buttons["note.redo"].firstMatch.tap()
        XCTAssertTrue((input.value as? String)?.contains("Area $q$ and $x^2$.") == true)
        capture("Redo preserves both equations")
        XCTAssertTrue(last.wait(for: \.isHittable, toEqual: true, timeout: 8))
        last.tap()
        XCTAssertTrue(last.waitForNonExistence(timeout: 4))
        capture("Editing display equation")
        input.typeText("z^3")
        XCTAssertTrue((input.value as? String)?.contains("$$\nz^3\n$$\n\nAfter the formula") == true)
        app.buttons["note.done"].firstMatch.tap()
        XCTAssertTrue(last.waitForExistence(timeout: 15))
        XCTAssertEqual(last.label, "z^3")
        capture("Edited display equation")
    }

    // Check.md holds x+2, a separate multiline y+3, a wide cubic, then a stacked fraction.
    private func openEquations() throws -> XCUIApplication {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_EQUATIONS_FIXTURE"] == "1")
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let row = app.buttons["note.Check.md"].firstMatch
        XCTAssertTrue(row.wait(for: \.isHittable, toEqual: true, timeout: 15))
        row.tap()
        let fraction = app.buttons["note.formula.3"].firstMatch
        XCTAssertTrue(fraction.wait(for: \.isHittable, toEqual: true, timeout: 30))
        return app
    }

    func testDisplayEquationLayout() throws {
        let app = try openEquations()
        let entries = (0...3).map { app.buttons["note.formula.\($0)"].firstMatch }
        let frames = entries.map(\.frame)
        print("Display frames", frames)
        capture("Display equations")
        XCTAssertEqual(entries[1].label, "y+3")
        XCTAssertGreaterThanOrEqual(frames[1].minY - frames[0].maxY, 6)
        XCTAssertLessThan(frames[0].height, frames[3].height)
        let editor = app.textViews["note-text"].firstMatch
        XCTAssertGreaterThan(frames[2].width, min(242, editor.frame.width - 64))
        for frame in frames {
            XCTAssertTrue(editor.frame.contains(frame))
            // XCUI subtracts fractional screen coordinates to calculate the height.
            XCTAssertGreaterThanOrEqual(frame.height, 44 - 0.001)
            XCTAssertEqual(frame.midX, editor.frame.midX, accuracy: 3)
        }
        let original = try XCTUnwrap(editor.value as? String)
        entries[1].coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
        XCTAssertTrue(entries[1].waitForNonExistence(timeout: 4))
        capture("Tapped the second equation")
        editor.typeText("z+4")
        let updated = original.replacingOccurrences(of: "\n$$\ny+3\n$$", with: "\n$$\nz+4\n$$")
        XCTAssertNotEqual(updated, original)
        XCTAssertEqual(editor.value as? String, updated)
        let done = app.buttons["note.done"].firstMatch
        XCTAssertTrue(done.wait(for: \.isHittable, toEqual: true, timeout: 4))
        let undo = app.buttons["note.undo"].firstMatch
        if !undo.exists || !undo.isHittable {
            app.buttons["note.more"].firstMatch.tap()
            XCTAssertTrue(undo.waitForExistence(timeout: 4))
            capture("History in More")
        }
        XCTAssertTrue(undo.isEnabled)
        undo.tap()
        XCTAssertEqual(editor.value as? String, original)
        done.tap()
        XCTAssertTrue(entries[1].waitForExistence(timeout: 12))
        capture("After Undo")
    }

    func testTapMultilineEquationInReader() throws {
        let app = try openEquations()
        app.buttons["note.more"].firstMatch.tap()
        app.buttons["note.reader.toggle"].firstMatch.tap()
        let first = app.buttons["x+2"].firstMatch
        XCTAssertTrue(first.wait(for: \.isHittable, toEqual: true, timeout: 8))
        let second = app.buttons.matching(NSPredicate(format: "label == %@", "y+3")).firstMatch
        let ready = second.wait(for: \.isHittable, toEqual: true, timeout: 5)
        capture("Reading both equations")
        XCTAssertTrue(ready)
        second.tap()
        let content = app.textViews["note.source.content"].firstMatch
        XCTAssertTrue(content.waitForExistence(timeout: 5))
        XCTAssertEqual(content.value as? String, "y+3")
        capture("Opened multiline source")
        content.tap()
        content.typeText("7")
        XCTAssertTrue(app.buttons["note.block.save"].firstMatch.isEnabled)
        app.buttons["Cancel"].firstMatch.tap()
        XCTAssertTrue(second.wait(for: \.isHittable, toEqual: true, timeout: 6))
        XCTAssertTrue(first.exists)
        capture("Reader after Cancel")
    }

    private func open(_ name: String, in app: XCUIApplication) throws {
        app.buttons["note.more"].firstMatch.tap()
        let buttons = app.buttons.matching(NSPredicate(format: "label == %@", name))
        XCTAssertTrue(buttons.firstMatch.waitForExistence(timeout: 5))
        let button = try XCTUnwrap(buttons.allElementsBoundByIndex.first(where: { $0.isHittable }))
        button.tap()
    }

    private func capture(_ name: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }
}
