import XCTest
@testable import TolariaCore

final class MarkdownToolbarRefreshTests: XCTestCase {
    func testInsertedMediaOpensTheSelectedFileWhenNamesOverlap() throws {
        let note = "Work/Plans/Today.md"
        let assets = ["Logo #1.png", "Work/Plans/Logo #1.png", "Work/Plans/Work/Plans/Logo #1.png",
                      "attachments/Logo #1.png", "Work/Plans/attachments/Logo #1.png",
                      "Work/Map.pdf", "Work/Plans/Work/Map.pdf"]
        let catalog = MarkdownCatalog(assets: assets, from: note)
        let query = "![["
        let match = try XCTUnwrap(MarkdownCompletion(in: query, selection: NSRange(location: 3, length: 0)))
        let options = catalog.choices(for: match)
        XCTAssertEqual(options.count, assets.count)
        for item in catalog.media {
            let option = try XCTUnwrap(options.first { $0 == item.choice })
            let text = try XCTUnwrap(match.edit(for: option)).applying(to: query)
            XCTAssertEqual(text, item.markdown)
            let inline = try XCTUnwrap(ReadingInline.parse(text).first)
            let link = try XCTUnwrap(inline.image?.target ?? inline.navigationTarget)
            XCTAssertEqual(AssetReference.resolve(link, from: note, assets: assets)?.path, item.path, text)
        }
    }

    func testMediaMenuRejectsAnOldRelativePathAfterMovingTheNote() throws {
        let assets = ["Logo.png", "Plans/Logo.png", "attachments/Logo.png"]
        let original = MarkdownCatalog(assets: assets, from: "Plans/Draft.md")
        let moved = MarkdownCatalog(assets: assets, from: "Work/Archive/Draft.md")
        let sibling = try XCTUnwrap(original.media.first { $0.path == assets[1] })
        let portable = try XCTUnwrap(original.media.last)
        XCTAssertEqual(portable.markdown, "![Logo](attachments/Logo.png)")
        XCTAssertTrue(moved.allowsInsertion(of: portable))
        XCTAssertFalse(moved.allowsInsertion(of: sibling))
        let picture = try XCTUnwrap(ReadingInline.parse(sibling.markdown).first?.image)
        XCTAssertNil(picture.resolve(from: "Plans/Draft.md", assets: ["Logo.png"]))
    }

    func testMediaFromANoteWithAnUnresolvableRelativeBase() throws {
        let note = "Plans/Meeting%3A1.md"
        let assets = ["Logo.png", "Plans/Logo.png"]
        let catalog = MarkdownCatalog(assets: assets, from: note)
        for item in catalog.media {
            let picture = try XCTUnwrap(ReadingInline.parse(item.markdown).first?.image)
            XCTAssertEqual(picture.resolve(from: note, assets: assets)?.path, item.path)
        }
    }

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
