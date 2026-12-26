import Foundation
import XCTest
@testable import TolariaCore

final class MarkdownCompletionTests: XCTestCase {
    func testWikilinkReplacesOnlyTheActiveQueryAndUsesExistingClosers() throws {
        let title = "🍎 See [[Proj"
        let target = note("projects/alpha.md", "Project Alpha")
        for tail in [" today", "]] today"] {
            let text = title + tail
            let selection = end(of: title)
            let match = try XCTUnwrap(MarkdownCompletion(in: text, selection: selection))
            let picker = try picker(for: match, notes: [target])
            let edit = try XCTUnwrap(picker.accept(picker.current, in: text, selection: selection))
            XCTAssertEqual(edit.applying(to: text), "🍎 See [[projects/alpha]] today")
            XCTAssertEqual(edit.selection, end(of: "🍎 See [[projects/alpha]]"))
        }
    }

    func testLinkAndMentionRetainExactPathWhenStemTargetsAnotherNote() throws {
        let other = note("people/A.md", "Andrew", "_archived: true")
        let person = note("people/A.md.md", "Alice", "type: Person")
        let notes = [other, person]
        let library = Library(notes: notes)
        for query in ["[[Ali", "@Ali"] {
            let match = try completion(query)
            let option = try XCTUnwrap(MarkdownCatalog(notes: notes).choices(for: match).first)
            XCTAssertEqual(option.insertion, "[[people/A.md.md]]")
            XCTAssertEqual(library.resolve(option.insertion)?.path, person.path)
            let edit = try XCTUnwrap(match.edit(for: option))
            let suffix = query.hasPrefix("@") ? " " : ""
            XCTAssertEqual(edit.applying(to: query), "[[people/A.md.md]]" + suffix)
        }
    }

    func testInactiveAndComposingInputNeverOffersChoices() {
        let ignored = ["[[a", "[[done]]", "[[text\nnew", "mail@example", "http://example",
                       "12:30", "# Header", "word#tag", "##", "email@", "plain /task",
                       "\\[[escaped", "```\n[[Code", "/invalid!", "/" + String(repeating: "a", count: 49)]
        for text in ignored {
            XCTAssertNil(MarkdownCompletion(in: text, selection: end(of: text)), text)
        }
        let text = "Inline `[[Code"
        XCTAssertNil(MarkdownCompletion(in: text + "`", selection: end(of: text)))
        let query = "🍎 [[Name"
        XCTAssertNil(MarkdownCompletion(in: query, selection: NSRange(location: 1, length: 0)))
        XCTAssertNil(MarkdownCompletion(in: query, selection: NSRange(location: 7, length: 1)))
        XCTAssertNil(MarkdownCompletion(in: query, selection: end(of: query), composing: true))
    }

    func testIdentitySearchIncludesTitleAliasPathTypeTagsAndExcludesBodyAndArchived() throws {
        let target = note("work/cafe-notes.md", "Café", "aliases: [Coffee]\ntype: Project\ntags: [Morning]")
        let archived = note("old/cafe.md", "Cafe", "_archived: true")
        let unrelated = note("other.md", "Other")
        let catalog = MarkdownCatalog(notes: [target, archived, unrelated])
        for query in ["cafe", "coffee", "work/", "project", "cafe-notes", "morning"] {
            let match = try completion("[[" + query)
            XCTAssertEqual(catalog.choices(for: match).map(\.title), ["Café"], query)
        }
        XCTAssertEqual(catalog.choices(for: try completion("[[snippet")), [])
    }

    func testRankingDeduplicatesPathsQualifiesTitlesAndCapsAtTen() throws {
        let exact = note("work/ref.md", "Ref")
        let notes = [note("prefix.md", "Reference"), note("ideas.md", "Ideas", "aliases: [Ref]"),
                     exact, exact, note("projects/ref.md", "Ref")]
        let more = (1...15).map { note("\($0).md", "Reference Guide \($0)") }
        let catalog = MarkdownCatalog(notes: notes + more)
        let choices = catalog.choices(for: try completion("[[ref"))
        XCTAssertEqual(choices.count, 10)
        XCTAssertEqual(choices.prefix(4).map(\.title), ["Ref (work)", "Ref (projects)", "Ideas", "Reference"])
    }

    func testMentionFiltersPeopleAndAddsSpaceOnlyWhenNeeded() throws {
        let person = note("people/maria.md", "Maria", "type: Person\naliases: [Meri]")
        let project = note("meri.md", "Meri", "type: Project")
        let query = "Talk to @Mer"
        for suffix in ["", " today"] {
            let text = query + suffix
            let cursor = end(of: query)
            let match = try XCTUnwrap(MarkdownCompletion(in: text, selection: cursor))
            let picker = try picker(for: match, notes: [project, person])
            XCTAssertEqual(picker.options.map(\.title), ["Maria"])
            let edit = try XCTUnwrap(picker.accept(picker.current, in: text, selection: cursor))
            XCTAssertEqual(edit.applying(to: text), "Talk to [[people/maria]] " + suffix.dropFirst())
        }
    }

    func testTagsAreUniqueAcrossActiveNotesAndKeepHierarchicalNames() throws {
        let tags = "tags: [design/ios, Design/IOS, daily]"
        let catalog = MarkdownCatalog(notes: [note("one.md", "First", tags),
                                              note("old.md", "Old", "tags: [demo]\n_archived: true")])
        let query = "🚀 #de"
        let match = try completion(query)
        let options = catalog.choices(for: match)
        XCTAssertEqual(options.map(\.title), ["#design/ios"])
        let edit = try XCTUnwrap(match.edit(for: XCTUnwrap(options.first)))
        XCTAssertEqual(edit.applying(to: query), "🚀 #design/ios ")
    }

    func testSlashAliasesLocalizedLabelsAndUndoableRange() throws {
        let catalog = MarkdownCatalog()
        XCTAssertEqual(catalog.choices(for: try completion("/")).count, 15)
        let french = try completion("/tit")
        let localized = catalog.choices(for: french, label: { $0 == .heading3 ? "Titre" : $0.rawValue })
        XCTAssertEqual(localized.map(\.action), [.heading3])
        let task = try completion("Day\n/todo")
        let option = try XCTUnwrap(catalog.choices(for: task).first)
        XCTAssertEqual(task.edit(for: option)?.applying(to: "Day\n/todo"), "Day\n- [ ] ")
        XCTAssertEqual(catalog.choices(for: try completion("/latex")).first?.action, .mathBlock)
    }

    func testEscapeAndStaleOrComposingCommitsCannotReplaceText() throws {
        let text = "/h"
        let cursor = end(of: text)
        var picker = try picker(for: completion(text))
        let first = picker.current
        picker.move(by: -1)
        XCTAssertEqual(picker.current, picker.options.last)
        picker.move(by: 1)
        XCTAssertEqual(picker.current, first)
        XCTAssertNil(picker.accept(first, in: "/x", selection: cursor))
        XCTAssertNil(picker.accept(first, in: text, selection: NSRange(location: 1, length: 0)))
        XCTAssertNil(picker.accept(first, in: text, selection: cursor, composing: true))
        picker.dismiss()
        XCTAssertNil(picker.accept(first, in: text, selection: cursor))
    }

    func testEmojiPayloadUsesSharedCatalogRankAndDoesNotAddSpace() throws {
        let data = Data(#"{"🚀":{"name":"rocket"},"🚂":{"name":"rocket train"},"🙂":{"name":"hello"}}"#.utf8)
        let emojis = try MarkdownEmoji.decode(data)
        let match = try completion("Ship :rock")
        let options = MarkdownCatalog().choices(for: match, emojis: emojis)
        XCTAssertEqual(options.count, 2)
        let edit = try XCTUnwrap(match.edit(for: XCTUnwrap(options.first)))
        XCTAssertEqual(edit.applying(to: "Ship :rock"), "Ship 🚀")
        XCTAssertEqual(edit.selection, end(of: "Ship 🚀"))
    }

    func testMediaAreLocalOnlyAndWritePortableDestinations() throws {
        let paths = ["attachments/Card (1).png", "attachments/Manual.pdf", "Pictures/sky.JPG",
                     "../escape.png", "/outside.png", "https://example.com/image.jpg",
                     "attachments/a/../escape.pdf", "attachments/%2e%2e/bad.pdf", ".git/config", "note.md"]
        let assets = paths.compactMap(MarkdownMedia.init)
        XCTAssertEqual(assets.count, 3)
        let match = try completion("See ![[ca")
        let options = MarkdownCatalog().choices(for: match, media: assets)
        let image = try XCTUnwrap(match.edit(for: XCTUnwrap(options.first)))
        XCTAssertEqual(image.applying(to: "See ![[ca"), "See ![Card (1)](attachments/Card%20%281%29.png)")
        let file = try XCTUnwrap(assets.first { $0.path.hasSuffix("pdf") })
        XCTAssertEqual(file.markdown, "[Manual](attachments/Manual.pdf)")
    }

    private func note(_ path: String, _ title: String, _ header: String = "") -> Note {
        let source = "---\n\(header)\n---\n# \(title)\n\nSnippet"
        return Note(path: path, source: source, modified: .distantPast)
    }

    private func end(of text: String) -> NSRange { NSRange(location: text.utf16.count, length: 0) }

    private func completion(_ text: String) throws -> MarkdownCompletion {
        try XCTUnwrap(MarkdownCompletion(in: text, selection: end(of: text)))
    }

    private func picker(for match: MarkdownCompletion, notes: [Note] = []) throws -> MarkdownPicker {
        let choices = MarkdownCatalog(notes: notes).choices(for: match)
        return try XCTUnwrap(MarkdownPicker(match: match, options: choices))
    }
}
