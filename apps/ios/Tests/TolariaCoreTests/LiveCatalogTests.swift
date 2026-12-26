import XCTest
@testable import TolariaCore

final class LiveCatalogTests: XCTestCase {
    private func note(_ metadata: String = "", title: String = "Grove", body: String = "") -> Note {
        let source = "---\n" + metadata + "\n---\n# " + title + "\n" + body
        return Note(path: "people/elm.md", source: source, modified: Date(timeIntervalSince1970: 12))
    }

    func testBodyOnlyEditsAndFlagsKeepTheCurrentSuggestionList() {
        let first = Library(notes: [note()])
        let edited = first.replacing(note("_favorite: true", body: "A new body with [[a link]]"))
        XCTAssertEqual(first.suggestionRevision, edited.suggestionRevision)
        XCTAssertNotEqual(first.notes.first?.body, edited.notes.first?.body)
    }

    func testIdentityChangesInvalidateAnOpenPicker() {
        let first = Library(notes: [note()])
        let updates = [
            note(title: "Cedar"), note("aliases: [Leah]"), note("tags: [plants]"),
            note("type: Person"), note("_archived: true")
        ]
        for change in updates {
            let updated = first.replacing(change)
            XCTAssertNotEqual(first.suggestionRevision, updated.suggestionRevision, change.source)
        }
    }

    func testHighlightedPathSurvivesReorderingAndRenamingForAnUnchangedQuery() throws {
        let text = "[[Gr"
        let caret = NSRange(location: text.utf16.count, length: 0)
        let match = try XCTUnwrap(MarkdownCompletion(in: text, selection: caret))
        let first = MarkdownChoice(trigger: .wiki, title: "Green", insertion: "[[original]]")
        let second = MarkdownChoice(trigger: .wiki, title: "Grove", insertion: "[[target]]")
        var picker = try XCTUnwrap(MarkdownPicker(match: match, options: [first, second]))
        picker.move(by: 1)
        let renamed = MarkdownChoice(trigger: .wiki, title: "Great", insertion: "[[target]]")
        let extra = MarkdownChoice(trigger: .wiki, title: "Grain", insertion: "[[new]]")
        let fresh = try XCTUnwrap(MarkdownPicker(
            match: match, options: [extra, first, renamed], restoring: picker.highlight
        ))
        XCTAssertEqual(fresh.current, renamed)
        XCTAssertNil(fresh.accept(second, in: text, selection: caret))
        let missing = try XCTUnwrap(MarkdownPicker(match: match, options: [extra, first], restoring: picker.highlight))
        XCTAssertEqual(missing.current, extra)
        let moved = try XCTUnwrap(MarkdownCompletion(in: "[[Ga", selection: caret))
        let revised = try XCTUnwrap(MarkdownPicker(
            match: moved, options: [extra, renamed], restoring: picker.highlight
        ))
        XCTAssertEqual(revised.current, extra)
    }

    func testMentionsTagsAndLinksDisappearWithTheirLastActiveSource() throws {
        let person = note("type: Person\naliases: [Leah]\ntags: [plants]")
        let empty = Library(notes: [])
        let active = empty.replacing(person)
        let archive = active.replacing(note("_archived: true\ntype: Person\naliases: [Leah]\ntags: [plants]"))
        let removed = active.removing(person)
        for text in ["@Leah", "[[Grove", "#pla"] {
            let caret = NSRange(location: text.utf16.count, length: 0)
            let match = try XCTUnwrap(MarkdownCompletion(in: text, selection: caret))
            XCTAssertEqual(MarkdownCatalog(notes: active.notes).choices(for: match).count, 1)
            for hidden in [empty, archive, removed] {
                XCTAssertNotEqual(active.suggestionRevision, hidden.suggestionRevision)
                XCTAssertTrue(MarkdownCatalog(notes: hidden.notes).choices(for: match).isEmpty)
            }
        }
        let restored = archive.replacing(person)
        XCTAssertNotEqual(archive.suggestionRevision, restored.suggestionRevision)
    }
}
