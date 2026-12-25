import Foundation
import XCTest
@testable import TolariaCore

final class NoteTests: XCTestCase {
    func testReadsLegacyFieldsAndExtractsMarkdownPreview() {
        let document = note("""
        ---
        title: Ignored
        Is A: '[[Project.md|Display]]'
        Status: Planned
        favorite: Yes
        Archived: 1
        _organized: true
        Tags: [work, 'on, hold']
        Aliases:
          - Example
          - "Another name"
        owner: '[[Bob]]'
        ---

        # 2. **Sketch**
        - [x] Read [[Topic#Details|summary]] and [website](https://example.test).
        ~~~
        [[Hidden]]
        ~~~~
        \u{60}\u{60}\u{60}swift
        [[Hidden]]
        \u{60}\u{60}\u{60}
        [[Alpha]] [[Topic#Details]]
        """)
        XCTAssertEqual(document.title, "2. Sketch")
        XCTAssertEqual(document.type, "Project")
        XCTAssertEqual(document.status, "Planned")
        XCTAssertTrue(document.favorite)
        XCTAssertTrue(document.archived)
        XCTAssertTrue(document.organized)
        XCTAssertEqual(document.tags, ["work", "on, hold"])
        XCTAssertEqual(document.aliases, ["Example", "Another name"])
        XCTAssertEqual(document.fields["owner"], "[[Bob]]")
        XCTAssertEqual(document.links, ["Alpha", "Topic#Details"])
        XCTAssertEqual(document.snippet, "Read summary and website.")
    }

    func testFirstContentLineDeterminesTitle() {
        let document = note("---\ntitle: Preferred\n---\nIntro\n# Late heading")
        XCTAssertEqual(document.title, "Preferred")
        XCTAssertEqual(note("## Heading").title, "Daily API Review")
        XCTAssertEqual(note("Body").type, "Note")
        XCTAssertEqual(note("Body").id, "Folder/daily-API_review.md")
        XCTAssertEqual(note(String(repeating: "a", count: 162)).snippet, String(repeating: "a", count: 160) + "...")
    }

    func testBodyOnlyChangeKeepsOriginalEnvelopeAndLineEndings() {
        let header = "\u{FEFF}---\r\nnote: |-\r\n  ---\r\n  # still text\r\n---\r\n"
        let document = note(header + "# Old\r\n")
        XCTAssertEqual(document.body, "# Old\r\n")
        XCTAssertEqual(document.replacingBody("# Next\n\nBody"), header + "# Next\r\n\r\nBody")
        XCTAssertEqual(note("---\na: 1\n---").replacingBody("Text"), "---\na: 1\n---\nText")
        XCTAssertEqual(note("\u{FEFF}Body").replacingBody("New"), "\u{FEFF}New")
    }

    func testChangesOnlyTheSelectedValue() throws {
        let text = """
        ---
        # keep
        data:
          Status: Nested
        'Status':   "old # one"  # color
        # retained
        template: |-
          '{{name}}'
          # content
        ---
        # Éléphant 🐘
        """
        let changed = try note(text).setting("status", to: "new # two")
        XCTAssertEqual(changed, text.replacingOccurrences(of: "old # one", with: "new # two"))
        XCTAssertThrowsError(try note(text).setting("data", to: "scalar"))
        XCTAssertThrowsError(try note(text).setting("data", to: nil))
        XCTAssertEqual(try note(text).setting("Status", to: "old # one"), text)
    }

    func testListsAndRelationshipsRetainBoundaries() throws {
        let text = "---\nTags:\n  - work\n  - home\n# keep me\nowner: '[[Ann]]'\n---\nbody"
        let tags = try note(text).setting("tags", to: "life, code")
        XCTAssertEqual(note(tags).tags, ["life", "code"])
        XCTAssertTrue(tags.contains("# keep me\nowner: '[[Ann]]'"))
        let changed = try note(tags).setting("aliases", to: #"["NY, NY", "LA"]"#)
        XCTAssertEqual(note(changed).aliases, ["NY, NY", "LA"])
        let related = try note(changed).setting("owner", to: "[[Folder/A#Plan|Lead]]")
        XCTAssertEqual(note(related).fields["owner"], "[[Folder/A#Plan|Lead]]")
        XCTAssertTrue(try note(related).setting("tags", to: nil).contains("# keep me"))
    }

    func testInsertionAndRemovalRoundTripByteForByte() throws {
        let original = "\u{FEFF}# Head\r\n\r\nText\r\n"
        let flagged = try note(original).setting("favorite", to: "true")
        XCTAssertEqual(flagged, "\u{FEFF}---\r\n_favorite: true\r\n---\r\n# Head\r\n\r\nText\r\n")
        XCTAssertEqual(try note(flagged).setting("_favorite", to: nil), original)
        XCTAssertEqual(try note(original).setting("missing", to: nil), original)
    }

    func testScalarTypesAndQuotedKey() throws {
        let updated = try note("Text").setting("Effort", to: "1.25")
        XCTAssertTrue(updated.contains("Effort: 1.25"))
        let dated = try note(updated).setting("Date", to: "2026-03-07")
        XCTAssertEqual(note(dated).fields["Date"], "2026-03-07")
        let empty = try note(dated).setting("Time: UTC", to: "")
        XCTAssertEqual(note(empty).fields["Time: UTC"], "")
        let text = try note(empty).setting("Time: UTC", to: "first\n---\nsecond")
        XCTAssertEqual(note(text).fields["Time: UTC"], "first\n---\nsecond")
        XCTAssertEqual(note(text).body, "Text")
    }

    func testInvalidHeadersAndAmbiguousAliasesBlockMutations() {
        let invalid = [
            "---\nkey: two\n", "---\nbad: [\n---\nText", "---\n- steps\n---\nText",
            "---\na: 1\na: 2\n---\nText", "---\nType: Apple\nIs A: Pear\n---\nText",
            "---\nTitle: ok\n\tbad: 3\n---\nText"
        ]
        for source in invalid {
            let document = note(source)
            XCTAssertTrue(document.invalidFrontmatter)
            XCTAssertThrowsError(try document.setting("a", to: "3"))
            XCTAssertEqual(document.replacingBody(document.body), source)
        }
        XCTAssertThrowsError(try note("Body").setting("  ", to: "x"))
        XCTAssertThrowsError(try note("Body").setting("bad\nkey", to: "x"))
    }

    func testCanonicalFlagsAndCustomKeysUseTheRightSpelling() throws {
        let text = "---\r\nArchived: no\r\nFavorite Index: 3\r\nMy Label: One\r\n---\r\nBody"
        let archived = try note(text).setting("_archived", to: "true")
        XCTAssertEqual(archived, text.replacingOccurrences(of: "Archived: no", with: "_archived: true"))
        XCTAssertEqual(note(archived).field("_favorite_index"), "3")
        let changed = try note(text).setting("my_label", to: "Two")
        XCTAssertTrue(changed.contains("My Label: \"Two\"\r\n"))
    }

    func testRelationshipsWithCommasAndNestedLists() throws {
        let document = note("---\nowner: [[Ana]]\ncontacts: ['[[Ana]]']\n---\nBody")
        XCTAssertEqual(document.fields["owner"], "[[Ana]]")
        let updated = try document.setting("contacts", to: "[[Ann]], [[Last, First|Lead]]")
        XCTAssertEqual(note(updated).fields["contacts"], #"["[[Ann]]","[[Last, First|Lead]]"]"#)
        let nested = note("---\nseries: [[a], [b]]\n---\nBody")
        XCTAssertThrowsError(try nested.setting("series", to: "single"))
    }

    func testAmbiguousOrAnnotatedValuesStayIntact() throws {
        let text = "---\nitems:\n  - red # note\n  - blue\nsize: &size 20\nheight: *size\n---\nBody"
        XCTAssertThrowsError(try note(text).setting("items", to: "one"))
        XCTAssertThrowsError(try note(text).setting("size", to: "40"))
        XCTAssertThrowsError(try note(text).setting("height", to: nil))
        let result = try note(text).setting("_organized", to: "true")
        XCTAssertEqual(result, text.replacingOccurrences(of: "\n---\n", with: "\n_organized: true\n---\n"))
    }

    func testLastKeyRemovalLeavesThematicBreakInsideBody() throws {
        let text = "---\na: 1\n---\n---\nText\n---\n"
        let revised = try note(text).setting("a", to: nil)
        XCTAssertEqual(note(revised).body, note(text).body)
        XCTAssertFalse(note(revised).invalidFrontmatter)
    }

    private func note(_ text: String) -> Note {
        Note(path: "Folder/daily-API_review.md", source: text, modified: .distantPast)
    }
}
