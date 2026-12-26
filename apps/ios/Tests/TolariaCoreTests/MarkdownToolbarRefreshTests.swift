import XCTest
@testable import TolariaCore

final class MarkdownToolbarRefreshTests: XCTestCase {
    func testTitleUpdatesLeaveFormattingButtonsAndScrollPositionAlone() {
        let first = Note(path: "a.md", source: "# One", modified: .distantPast)
        let renamed = Note(path: "a.md", source: "# Two", modified: .distantPast)
        let pending = MarkdownCatalog()
        let before = MarkdownCatalog(notes: [first])
        let after = MarkdownCatalog(notes: [renamed])
        XCTAssertEqual(MarkdownToolbarRefresh(from: before, to: pending, hasPicker: false), .keep)
        XCTAssertEqual(MarkdownToolbarRefresh(from: pending, to: after, hasPicker: false), .keep)
        XCTAssertEqual(MarkdownToolbarRefresh(from: before, to: after, hasPicker: false), .keep)
    }

    func testAttachmentButtonChangesOnlyWhenSwitchingBetweenMenuAndFilePicker() {
        let pending = MarkdownCatalog()
        let first = MarkdownCatalog(assets: ["a.png"])
        let second = MarkdownCatalog(assets: ["b.pdf", "c.jpg"])
        XCTAssertEqual(MarkdownToolbarRefresh(from: first, to: pending, hasPicker: false), .attachment)
        XCTAssertEqual(MarkdownToolbarRefresh(from: pending, to: second, hasPicker: false), .attachment)
        XCTAssertEqual(MarkdownToolbarRefresh(from: first, to: second, hasPicker: false), .keep)
    }

    func testOnlyChangedCatalogsInvalidateTheVisibleSuggestions() {
        let original = MarkdownCatalog(assets: ["a.png"])
        let updated = MarkdownCatalog(assets: ["b.png"])
        XCTAssertEqual(MarkdownToolbarRefresh(from: original, to: original, hasPicker: true), .keep)
        XCTAssertEqual(MarkdownToolbarRefresh(from: original, to: MarkdownCatalog(), hasPicker: true), .picker)
        XCTAssertEqual(MarkdownToolbarRefresh(from: original, to: updated, hasPicker: true), .picker)
    }

    func testDeferredMenuCannotInsertRemovedOrDifferentlyEncodedFilePaths() throws {
        let original = MarkdownCatalog(assets: ["attachments/Café.png"])
        let picture = try XCTUnwrap(original.media.first)
        let renamed = MarkdownCatalog(assets: ["attachments/Cafe\u{301}.png"])
        let retained = MarkdownCatalog(assets: ["x.gif", "attachments/Café.png"])
        XCTAssertTrue(retained.allowsInsertion(of: picture))
        XCTAssertFalse(MarkdownCatalog().allowsInsertion(of: picture))
        XCTAssertFalse(renamed.allowsInsertion(of: picture))
        XCTAssertFalse(MarkdownCatalog(assets: ["Café.png"]).allowsInsertion(of: picture))
    }
}
