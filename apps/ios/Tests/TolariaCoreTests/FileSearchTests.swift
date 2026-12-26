import XCTest
@testable import TolariaCore

final class FileSearchTests: XCTestCase {
    let path = "Projects/Résumé 923.pdf"
    let recents = SearchRecents()

    func testMixedRankingAndLimitLeaveRelationshipCandidatesNoteOnly() {
        let notes = (1...24).map {
            Note(path: "Plan\($0).md", source: "# Resume 923.pdf plan \($0)", modified: .distantPast)
        }
        let library = Library(notes: notes, assets: [path])
        let results = library.destinations("Resume 923.pdf", recent: recents)
        XCTAssertEqual(results.count, 16)
        XCTAssertEqual(results.first?.path, path)
        XCTAssertEqual(results.first?.title, "Résumé 923.pdf")
        XCTAssertTrue(results.dropFirst().allSatisfy { $0.path.hasSuffix(".md") })
        XCTAssertEqual(library.quickOpen("Resume 923.pdf").count, 16)
        XCTAssertNil(library.resolve(path))
        XCTAssertEqual(library.destinations("projects/resume", recent: recents).first?.path, path)
    }

    func testExactNoteTitlePrecedesFilePrefixWithoutRevealingArchivedOrMetadataRows() {
        let current = Note(path: "Test.md", source: "# Receipt", modified: .distantPast)
        let archived = Note(path: "Receipt.md", source: "---\n_archived: true\n---\n# Receipt", modified: .distantPast)
        let assets = ["receipt.png", "views/receipt.yml", "../receipt", ".git/receipt", "layouts/receipt.yml"]
        let library = Library(notes: [current, archived], assets: assets)
        let results = library.destinations("receipt", recent: recents)
        XCTAssertEqual(results.map(\.path), ["Test.md", "receipt.png"])
    }

    func testRootDocumentBeatsANestedFilenameForWikilinks() {
        let root = Note(path: "Plan.markdown", source: "# Original", modified: .distantPast)
        let nested = Note(path: "Archive/Plan.md", source: "# Past", modified: .distantPast)
        let library = Library(notes: [nested, root])
        XCTAssertEqual(library.resolve("[[Plan]]")?.path, root.path)
        XCTAssertEqual(library.resolve("[[Archive/Plan]]")?.path, nested.path)
    }

    func testRecentsUseCurrentInventoryAndPreserveLastChoiceAfterEditing() {
        let note = Note(path: "Plan.md", source: "# Plan", modified: .distantPast)
        let library = Library(notes: [note], assets: [path])
        var recent = recents
        recent.remember(query: "Plan", path: note.path)
        recent.remember(query: "photo", path: "Removed.png")
        recent.remember(query: "Resume", path: path)
        XCTAssertEqual(library.destinations(" ", recent: recent).map(\.path), [path, note.path])
        let next = library.replacing(note.revised(source: "# New", modified: .distantFuture))
        XCTAssertEqual(next.destinations("", recent: recent).map(\.title), ["Résumé 923.pdf", "New"])
        XCTAssertEqual(next.removing(note).destinations("", recent: recent).map(\.path), [path])
        let changed = Library(notes: [note])
        XCTAssertEqual(changed.destinations("", recent: recent).map(\.path), [note.path])
    }
}
