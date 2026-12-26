import XCTest
@testable import TolariaCore

final class MarkdownListCommandTests: XCTestCase {
    func testStartingAListOnAnEmptyParagraphLeavesBothSeparators() {
        let source = "Before\r\n\r\nAfter"
        let caret = NSRange(location: 8, length: 0)
        let task = MarkdownAction.taskList.edit(in: source, selection: caret)
        XCTAssertEqual(task.applying(to: source), "Before\r\n- [ ] \r\nAfter")
        XCTAssertEqual(task.selection.location, 14)
    }

    func testRichNumberingSkipsBlankSeparatorsAndRenumbersAMixedSelection() {
        let text = "🍎\r\n\r\n9) Banana\n   \nCrème"
        let lines = NSRange(location: 0, length: text.utf16.count)
        let result = MarkdownAction.orderedList.edit(in: text, selection: lines).applying(to: text)
        XCTAssertEqual(result, "1. 🍎\r\n\r\n2. Banana\n   \n3. Crème")
    }

    func testMixedTaskConversionRetainsCheckedMarkersAndTogglesAsOneList() {
        let text = "- [X] Done\nPlan\n+ [ ] Open"
        let lines = NSRange(location: 0, length: text.utf16.count)
        let task = MarkdownAction.taskList.edit(in: text, selection: lines)
        let result = task.applying(to: text)
        XCTAssertEqual(result, "- [X] Done\n- [ ] Plan\n+ [ ] Open")
        let plain = MarkdownAction.taskList.edit(in: result, selection: task.selection)
        XCTAssertEqual(plain.applying(to: result), "Done\nPlan\nOpen")
    }

    func testIndentMovesATaskWithNestedChildrenAndPreservesTheParentCaret() {
        let text = "- [ ] Today\r\n- [x] Plan\r\n  - [X] Call\r\n    1. Ask\r\n  Context\r\n- [ ] Next"
        let expected = "- [ ] Today\r\n  - [x] Plan\r\n    - [X] Call\r\n      1. Ask\r\n    Context\r\n- [ ] Next"
        let caret = NSRange(location: (text as NSString).range(of: "Plan").location + 2, length: 0)
        let indent = MarkdownAction.indent.edit(in: text, selection: caret)
        let nested = indent.applying(to: text)
        XCTAssertEqual(nested, expected)
        XCTAssertEqual(indent.selection.location, caret.location + 2)
        let revert = MarkdownAction.outdent.edit(in: nested, selection: indent.selection)
        XCTAssertEqual(revert.applying(to: nested), text)
        XCTAssertEqual(revert.selection, caret)
    }

    func testQuotePreservesChecklistContent() {
        let text = "- [x] Keep the marker\n- [ ] Leave open"
        let lines = NSRange(location: 0, length: text.utf16.count)
        let quote = MarkdownAction.quote.edit(in: text, selection: lines)
        let quoted = quote.applying(to: text)
        XCTAssertEqual(quoted, "> - [x] Keep the marker\n> - [ ] Leave open")
        let undo = MarkdownAction.quote.edit(in: quoted, selection: quote.selection)
        XCTAssertEqual(undo.applying(to: quoted), text)
    }

    func testSourceModeNumbersEverySelectedLineAndRestartsAtOne() {
        let text = "9. First\r\n\r\n4) Next\nLeave alone"
        let lines = NSRange(location: 0, length: (text as NSString).range(of: "Leave").location)
        let numbered = MarkdownAction.orderedList.edit(in: text, selection: lines, sourceMode: true)
        XCTAssertEqual(numbered.applying(to: text), "1. First\r\n2. \r\n3. Next\nLeave alone")
    }

    func testSourceIndentOnlyChangesSelectedRows() {
        let text = "- [X] Plan\n  - [ ] Details"
        let caret = NSRange(location: 7, length: 0)
        let added = MarkdownAction.indent.edit(in: text, selection: caret, sourceMode: true)
        XCTAssertEqual(added.applying(to: text), "  - [X] Plan\n  - [ ] Details")
    }

    func testOutdentOnTopLevelTaskLeavesChildrenInPlace() {
        let text = "- [X] Parent\n  - [ ] Child"
        let edit = MarkdownAction.outdent.edit(in: text, selection: NSRange(location: 8, length: 0))
        XCTAssertEqual(edit.applying(to: text), text)
    }

    func testSourceNumberingOnlyReplacesOrderedMarkers() {
        let text = "- [X] Plan\n8) Next"
        let lines = NSRange(location: 0, length: text.utf16.count)
        let numbered = MarkdownAction.orderedList.edit(in: text, selection: lines, sourceMode: true)
        XCTAssertEqual(numbered.applying(to: text), "1. - [X] Plan\n2. Next")
    }
}
