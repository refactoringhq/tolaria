import XCTest
@testable import TolariaCore

final class FolderMoveImpactTests: XCTestCase {
    func testMovingTheParentCountsEachRewrittenNoteOnceIncludingExternalNotes() throws {
        let library = Library(notes: [
            note("Field/Maps/Stop.md", "[Guide](../../Guide.md)"),
            note("Field/Maps/No links.md", "Stop"),
            note("Guide.md", "[[Field/Maps/Stop#View|map]]\n[Stop](Field/Maps/Stop.md)\n![](Field/lake.png)"),
            note("Snippet.md", "\u{60}[[Field/Maps/Stop]]\u{60}"),
            note("Sibling.md", "[[Field notes/Keep]]"),
            note("Field notes/Keep.md", "Unrelated")
        ])
        let impact = FolderMoveImpact(source: "Field", destination: "Plans/Field")
        let affected = try impact.rewrittenNotes(in: library, assets: ["Field/lake.png"], alias: nil)
        XCTAssertEqual(affected, ["Field/Maps/Stop.md", "Guide.md"])
    }

    func testMovingTheFolderQualifiesShortLinksButLeavesRelativeImagesAlone() throws {
        let notes = [note("Guide.md", "[[Stop]]"), note("Field/Stop.md", "![Lake](lake.png)")]
        let impact = FolderMoveImpact(source: "Field", destination: "Trip")
        let affected = try impact.rewrittenNotes(in: Library(notes: notes), assets: ["Field/lake.png"], alias: nil)
        XCTAssertEqual(affected, ["Guide.md"])
    }

    private func note(_ path: String, _ text: String) -> Note {
        Note(path: path, source: text, modified: .distantPast)
    }
}
