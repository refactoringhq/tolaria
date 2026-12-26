import XCTest
@testable import TolariaCore

final class SuggestionSnapshotTests: XCTestCase {
    private let session = UUID()
    private let assets = UUID()
    private let revision = UUID()
    private var request: SuggestionSnapshot.Input {
        SuggestionSnapshot.Input(session: session, revision: revision, assets: assets)
    }

    private var catalog: MarkdownCatalog {
        let note = Note(path: "a.md", source: "# Alpine", modified: .distantPast)
        return MarkdownCatalog(notes: [note], assets: ["attachments/Café.png"])
    }

    func testTitleSaveDropsOldLinksButTheOpenMenuCanStillInsertTheSameFile() throws {
        let original = catalog
        let image = try XCTUnwrap(original.media.first)
        let saved = SuggestionSnapshot(request, catalog: original)
        let next = SuggestionSnapshot.Input(session: session, revision: UUID(), assets: assets)
        let pending = saved.catalog(for: next)
        XCTAssertTrue(pending.allowsInsertion(of: image))
        XCTAssertEqual(MarkdownToolbarRefresh(from: original, to: pending, hasPicker: false), .keep)
        XCTAssertEqual(MarkdownToolbarRefresh(from: original, to: pending, hasPicker: true), .picker)
        let selection = NSRange(location: 5, length: 0)
        let match = try XCTUnwrap(MarkdownCompletion(in: "[[Alp", selection: selection))
        XCTAssertEqual(saved.catalog(for: request).choices(for: match).count, 1)
        XCTAssertTrue(pending.choices(for: match).isEmpty)
        XCTAssertEqual(saved.catalog(for: next).id, pending.id)
    }

    func testChangedInventoryOrSessionCannotBorrowThePreviousMediaMenu() throws {
        let original = catalog
        let image = try XCTUnwrap(original.media.first)
        let saved = SuggestionSnapshot(request, catalog: original)
        let renamed = SuggestionSnapshot.Input(session: session, revision: revision, assets: UUID())
        let switched = SuggestionSnapshot.Input(session: UUID(), revision: revision, assets: assets)
        for updated in [renamed, switched] {
            XCTAssertNotEqual(updated, request)
            let pending = saved.catalog(for: updated)
            XCTAssertFalse(pending.allowsInsertion(of: image))
            XCTAssertTrue(pending.media.isEmpty)
        }
    }
}
