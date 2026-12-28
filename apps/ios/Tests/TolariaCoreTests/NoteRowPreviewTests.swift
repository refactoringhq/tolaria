import XCTest
@testable import TolariaCore

final class NoteRowPreviewTests: XCTestCase {
    private let note = Note(path: "untitled-note-123.md", source: "\n# \n\n", modified: Date(timeIntervalSince1970: 0))

    func testOnlyAnUntitledDraftGetsThePlaceholder() {
        let saved = NoteRowPreview(note: note)
        XCTAssertEqual(saved.title, "Untitled Note 123")
        let empty = NoteRowPreview(note: note, draft: note.body, placeholder: "New Note")
        XCTAssertEqual(empty.title, "New Note")
        XCTAssertEqual(empty.snippet, "")
        let body = NoteRowPreview(note: note, draft: "\n# \n\nA thought", placeholder: "New Note")
        XCTAssertEqual(body.title, "New Note")
        XCTAssertEqual(body.snippet, "A thought")
        XCTAssertEqual(note.path, "untitled-note-123.md")
    }

    func testDraftUsesTheSameMarkdownAsTheSavedNoteWithoutRepeatingTheHeading() {
        let heading = "\n# **Travel** [[Plans|ideas]]\n"
        let first = NoteRowPreview(note: note, draft: heading, placeholder: "New Note")
        XCTAssertEqual(first.title, "Travel ideas")
        XCTAssertEqual(first.snippet, "")
        let source = heading + "\n- [ ] Meet [Kim](https://example.test) on **Friday**."
        let draft = NoteRowPreview(note: note, draft: source, placeholder: "New Note")
        let saved = NoteRowPreview(note: note.revised(source: source, modified: note.modified))
        XCTAssertEqual(draft.title, saved.title)
        XCTAssertEqual(draft.snippet, "Meet Kim on Friday.")
        XCTAssertEqual(draft.snippet, saved.snippet)
    }

    func testAHeadingLaterInTheBodyDoesNotReplaceTheTitle() {
        let saved = note.revised(source: "---\ntitle: Trail\n---\nIntro", modified: note.modified)
        let draft = NoteRowPreview(note: saved, draft: "New intro\n# Late")
        XCTAssertEqual(draft.title, "Trail")
        XCTAssertEqual(draft.snippet, "New intro")
    }

    func testLongBodyKeepsTheCompleteStoredPreviewWhenItsFirstParagraphIsOutsideTheExcerpt() {
        let source = "# Last trip\n" + String(repeating: "\n", count: 10_000) + "On the coast"
        let saved = note.revised(source: source, modified: note.modified)
        let preview = NoteRowPreview(note: saved, draft: "# Next trip\n" + source)
        XCTAssertEqual(preview.title, "Next trip")
        XCTAssertEqual(preview.snippet, "On the coast")
    }
}
