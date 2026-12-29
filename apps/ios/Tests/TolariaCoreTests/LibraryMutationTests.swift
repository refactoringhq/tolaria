import XCTest
@testable import TolariaCore

final class LibraryMutationTests: XCTestCase {
    func testExactPathOutranksAnAliasThenRemovalRestoresBacklinks() {
        let target = note("Places/Sea.md", "# Sea", alias: "Café")
        let source = note("Links.md", "See [[Cafe]], [[Café#Heading]], [[Café.md|Bistro]].")
        let initial = Library(notes: [target, source])
        let exact = note("Café.md", "# Coffee")
        let shadowed = initial.replacing(exact)
        XCTAssertEqual(shadowed.resolve("Café"), exact)
        XCTAssertNil(shadowed.resolve("Cafe"))
        XCTAssertEqual(shadowed.backlinks(to: exact), [source])
        XCTAssertEqual(shadowed.backlinks(to: target), [])
        XCTAssertEqual(shadowed.removing(exact).backlinks(to: target), [source])
        XCTAssertEqual(initial.backlinks(to: target), [source])
    }

    func testAliasAndRepeatedHeadingEditsPreserveUnchangedDestinations() {
        let alpha = note("A.md", "# Alpha", alias: "Atlas")
        let beta = note("B.md", "# Beta", alias: "Atlas")
        let source = note("C.md", "[[Atlas]] [[A#Top]] [[A#B]] [[C]] [[B]]")
        let library = Library(notes: [alpha, beta, source])
        let edited = note("C.md", "[[Atlas]] [[A#B]] [[C]]", time: 4)
        let updated = library.replacing(edited)
        XCTAssertNil(updated.resolve("Atlas"))
        XCTAssertEqual(updated.backlinks(to: alpha), [edited])
        XCTAssertEqual(updated.backlinks(to: beta), [])
        XCTAssertEqual(updated.backlinks(to: edited), [])
        let renamed = note("A.md", "# Alpha", alias: "Book")
        let changed = updated.replacing(renamed)
        XCTAssertEqual(changed.resolve("Atlas"), beta)
        XCTAssertEqual(changed.backlinks(to: beta), [edited])
        XCTAssertEqual(library.backlinks(to: beta), [source])
    }

    func testSearchAndNeighborhoodMatchARebuildThroughSeveralEdits() {
        var library = Library(notes: [note("Old.md", "[[New]] [[Extra]]"), note("Log.md", "[[New]]")])
        let updates = [
            note("Entry.md", "# New\nFresh text", time: 3, alias: "Extra"),
            note("Entry.md", "# Latest\nCheck [[Old]]", time: 4, alias: "New"),
            note("New.md", "# Extra", time: 4), note("Old.md", "Different", time: 0),
            note("New.md.md", "# Double", time: 2), note("Log.md", "[[New.md]] [[Extra]]", time: 7)
        ]
        for replacement in updates {
            let other = library.notes.filter { $0.path != replacement.path }
            library = library.replacing(replacement)
            compare(library, with: Library(notes: [replacement] + other))
        }
        for removed in updates {
            let expected = Library(notes: library.notes.filter { $0.path != removed.path })
            library = library.removing(removed)
            compare(library, with: expected)
        }
    }

    func testRepeatedPathsPreserveFirstEntryUntilExplicitReplacement() {
        let first = note("Same.md", "# Original")
        let duplicate = note("Same.md", "# Copy")
        let source = note("Source.md", "[[Copy]]")
        let library = Library(notes: [first, duplicate, source])
        XCTAssertEqual(library["Same.md"], first)
        XCTAssertEqual(library.backlinks(to: first), [source])
        let changed = library.replacing(note("Same.md", "# Unique"))
        XCTAssertFalse(changed.quickOpen("Copy").contains { $0.path == first.path })
        XCTAssertEqual(changed.backlinks(to: first), [])
        XCTAssertEqual(changed.notes.count, 2)
    }

    func testCachedFavoritesAndTypesStayExactAcrossMutations() {
        let first = Note(path: "A.md", source: "---\ntype: Project\n_favorite: true\n_favorite_index: 2\n---\n# A",
                         modified: Date(timeIntervalSince1970: 1))
        let second = Note(path: "B.md", source: "---\ntype: Place\n_favorite: true\n_favorite_index: 1\n---\n# B",
                          modified: Date(timeIntervalSince1970: 2))
        let kind = Note(path: "Book.md", source: "---\ntype: Type\n---\n# Book",
                        modified: Date(timeIntervalSince1970: 3))
        var library = Library(notes: [first, second, kind])
        XCTAssertEqual(library.favorites.map(\.path), ["B.md", "A.md"])
        XCTAssertEqual(library.types, ["Book", "Place", "Project"])

        let archived = Note(path: "B.md", source: "---\ntype: Place\n_favorite: true\n_archived: true\n---\n# B",
                            modified: Date(timeIntervalSince1970: 4))
        library = library.replacing(archived)
        XCTAssertEqual(library.favorites.map(\.path), ["A.md"])

        let renamedType = Note(path: "Book.md", source: "---\ntype: Type\n---\n# Essay",
                               modified: Date(timeIntervalSince1970: 5))
        library = library.replacing(renamedType)
        XCTAssertEqual(library.types, ["Essay", "Place", "Project"])

        library = library.removing(first)
        XCTAssertTrue(library.favorites.isEmpty)
        XCTAssertEqual(library.types, ["Essay", "Place"])
    }

    private func compare(_ actual: Library, with expected: Library) {
        XCTAssertEqual(actual.notes, expected.notes)
        XCTAssertEqual(actual.favorites, expected.favorites)
        XCTAssertEqual(actual.types, expected.types)
        for note in actual.notes {
            XCTAssertEqual(actual[note.path], expected[note.path])
            XCTAssertEqual(actual.backlinks(to: note), expected.backlinks(to: note))
            XCTAssertEqual(actual.members(of: .neighborhood(note.path)), expected.members(of: .neighborhood(note.path)))
        }
        for query in ["New", "New.md", "Old", "Latest", "Extra", "Fresh", "Double"] {
            XCTAssertEqual(actual.quickOpen(query), expected.quickOpen(query))
            XCTAssertEqual(actual.resolve(query), expected.resolve(query))
        }
    }

    private func note(_ path: String, _ body: String, time: TimeInterval = 1, alias: String = "") -> Note {
        let text = alias.isEmpty ? body : "---\naliases: [\(alias)]\n---\n\(body)"
        return Note(path: path, source: text, modified: Date(timeIntervalSince1970: time))
    }
}
