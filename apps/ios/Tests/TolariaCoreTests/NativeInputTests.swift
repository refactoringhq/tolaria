import XCTest
@testable import TolariaCore

final class NativeInputTests: XCTestCase {
    let source = "🦋 Paris\r\n"
    let range = NSRange(location: 3, length: 5)
    let link = "![trip](attachments/flight.jpg)"

    func testImportReturnsTheEditedBodyAndCaretForTheSessionEvenWhenInputIsTemporarilyFrozen() throws {
        let insertion = AttachmentInsertion(text: source, raw: false, range: range)
        let edit = try XCTUnwrap(insertion.proposal(for: source, raw: false, markup: link))
        XCTAssertEqual(edit.applying(to: source), "🦋 " + link + "\r\n")
        XCTAssertEqual(edit.selection, NSRange(location: 3 + link.utf16.count, length: 0))
    }

    func testStaleContentDifferentModeAndSplitSurrogateAreRejected() {
        let insertion = AttachmentInsertion(text: source, raw: false, range: range)
        XCTAssertNil(insertion.proposal(for: source + "Later", raw: false, markup: link))
        XCTAssertNil(insertion.proposal(for: source, raw: true, markup: link))
        let invalid = AttachmentInsertion(text: source, raw: false, range: NSRange(location: 1, length: 0))
        XCTAssertNil(invalid.proposal(for: source, raw: false, markup: link))
    }

    func testIMECommitFromThePreviousEditorModeCannotReplaceMetadata() {
        XCTAssertFalse(EditorInput.accepts(marked: true, sourceMode: false, current: false))
        XCTAssertFalse(EditorInput.accepts(marked: false, sourceMode: false, current: true))
        XCTAssertFalse(EditorInput.accepts(marked: false, sourceMode: true, current: false))
        XCTAssertTrue(EditorInput.accepts(marked: false, sourceMode: false, current: false))
    }
}
