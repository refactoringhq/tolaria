import XCTest
@testable import TolariaCore

final class PreviewPrivacyTests: XCTestCase {
    func testFreshIndexNeverTreatsUnclosedMetadataAsNoteContent() {
        let source = "\u{FEFF}---\r\nprivate: confidential\r\nowner: [[Secret]]\r\n![[Private.png]]"
        let note = Note(path: "Plans.md", source: source, modified: .distantPast)
        let library = Library(notes: [note])
        XCTAssertTrue(note.invalidFrontmatter)
        XCTAssertFalse(note.canPreviewBody)
        XCTAssertTrue(note.source.utf8.elementsEqual(source.utf8))
        XCTAssertEqual(note.title, "Plans")
        XCTAssertEqual(note.snippet, "")
        XCTAssertEqual(note.links, [])
        XCTAssertEqual(NoteRowPreview(note: note).snippet, "")
        XCTAssertEqual(NoteRowPreview(note: note, draft: note.body).snippet, "")
        XCTAssertTrue(library.quickOpen("confidential").isEmpty)
        XCTAssertEqual(library.quickOpen("plans").map(\.path), ["Plans.md"])
    }

    func testBrokenRevisionsRetainOnlyTheLastSafePreviewUntilRepaired() {
        let saved = Note(path: "A.md", source: "# Plan\nMeet [[Kim]]", modified: .distantPast)
        let broken = saved.revised(source: "---\nprivate: confidential", modified: .distantFuture)
        let second = broken.revised(source: "---\nprivate: [[Secret]]", modified: .distantFuture)
        for revision in [broken, second] {
            XCTAssertEqual(revision.title, saved.title)
            XCTAssertEqual(revision.links, saved.links)
            XCTAssertEqual(revision.snippet, saved.snippet)
            XCTAssertEqual(NoteRowPreview(note: revision, draft: revision.body).snippet, saved.snippet)
        }
        let fixed = second.revised(source: "---\nprivate: confidential\n---\n# Trip\nCall Jo", modified: .distantFuture)
        XCTAssertTrue(fixed.canPreviewBody)
        XCTAssertEqual(fixed.snippet, "Call Jo")
        XCTAssertEqual(fixed.title, "Trip")
        XCTAssertEqual(fixed.links, [])
    }

    func testClosedButInvalidHeaderStillHasAnUnambiguousBody() {
        let source = "---\nprivate: [\n---\n# Public\nCall [[Jo]]"
        let note = Note(path: "Plans.md", source: source, modified: .distantPast)
        XCTAssertTrue(note.invalidFrontmatter)
        XCTAssertTrue(note.canPreviewBody)
        XCTAssertEqual(note.title, "Public")
        XCTAssertEqual(note.snippet, "Call Jo")
        XCTAssertEqual(note.links, ["Jo"])
    }
}
