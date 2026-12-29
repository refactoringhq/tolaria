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

    func testTablePreviewUsesDecodedColumnNamesInDraftsAndSavedNotes() {
        let header = "| **Name**<br/>and role | Price \\| day |"
        let source = "# Plans\r\n\r\n" + header + "\r\n| --- | ---: |\r\n| Lin | 42 |"
        let saved = note.revised(source: source, modified: note.modified)
        XCTAssertEqual(saved.snippet, "Name and role · Price | day")
        XCTAssertEqual(NoteRowPreview(note: note, draft: source).snippet, saved.snippet)
        XCTAssertEqual(saved.source, source)
        XCTAssertEqual(NotePreview("A|B|C\n---|---|---\n1|2|3").snippet, "A · B · C")
    }

    func testPipeInProseOrCodeIsNotATableHeading() {
        let intro = "North | South"
        XCTAssertEqual(NotePreview(intro + "\n\n---|---").snippet, intro)
        XCTAssertEqual(NotePreview(intro + "\n\nA|B\n---|---").snippet, intro)
        XCTAssertEqual(NotePreview("See [[Map|routes]]\n\nA|B\n---|---").snippet, "See routes")
        XCTAssertEqual(NotePreview("~~~swift\nlet seats = 12\n~~~").snippet, "let seats = 12")
        XCTAssertEqual(NotePreview("~~~md\nNorth | South\n---|---\n~~~").snippet, intro)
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

    func testImageEmbedsAreSkippedInNotePreviews() {
        let markdown = "# Dolomites in July\n\n![Lago di Braies](../assets/dolomites-lake.png)\n\nTake the early train."
        XCTAssertEqual(NotePreview(markdown).snippet, "Take the early train.")
        let wiki = "# Gallery\n\n![[dolomites-lake.png]]\n\nMorning fog over the valley."
        XCTAssertEqual(NotePreview(wiki).snippet, "Morning fog over the valley.")
        let inline = "![icon](a.png) Lake sunrise"
        XCTAssertEqual(NotePreview(inline).snippet, "Lake sunrise")
        let onlyImage = "# Photo\n\n![Lago di Braies](../assets/dolomites-lake.png)"
        XCTAssertEqual(NotePreview(onlyImage).snippet, "")
    }
}
