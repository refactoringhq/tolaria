import Foundation
import XCTest
@testable import TolariaCore

final class NeighborhoodTests: XCTestCase {
    func testGroupsKeepSourceSortByKindAndDeduplicateWithinEachDistinctGroup() {
        let source = note("projects/source", "Essay", """
        type: Type
        aliases: [Draft]
        related_to: ["[[first]]", "[[second]]", "[[first]]", "[[Draft]]"]
        """)
        let first = note("first", "First", "belongs_to: '[[Draft]]'\ntype: Essay").dated(1)
        let second = note("second", "Second", "related_to: '[[Essay]]'").dated(3)
        let event = note("event", "Event", """
        type: Event
        related_to: '[[projects/source.md]]'
        belongs_to: '[[Draft]]'
        """)
        let custom = note("custom", "Something", "project_owner: '[[Draft]]'")
        let backlink = note("backlink", "Backlink", body: "[[Draft|Plan]] [[projects/source#State]]")
        let library = Library(notes: [event, first, source, second, custom, backlink])
        let result = library.neighborhood(for: source)
        XCTAssertEqual(result.groups.map(\.label), [
            .instances, .relatedTo, .children, .events, .referencedBy, .custom("Project Owner"), .backlinks
        ])
        XCTAssertEqual(result.groups.map(\.notes), [[first], [second, first], [first], [event],
                                                    [second], [custom], [backlink]])
        XCTAssertEqual(result.notes.first, source)
        XCTAssertEqual(result.references.flatMap(\.notes), [first, first, event, second, custom, backlink])
        XCTAssertEqual(Set(result.groups.map(\.id)).count, result.groups.count)
    }

    func testDirectTargetsRespectExactPathsAmbiguityAndSameNameGroups() {
        let source = note("source", "Source", """
        topics: ["[[Shared]]", "[[area/two.md#Notes|Chosen]]", "[[missing]]"]
        type: '[[Shared]]'
        _private: '[[area/one]]'
        """)
        let one = note("area/one", "Shared", "topics: '[[source]]'")
        let two = note("area/two", "Shared")
        let board = Library(notes: [one, two, source]).neighborhood(for: source)
        XCTAssertEqual(board.groups.map(\.kind), [.direct, .inverse])
        XCTAssertEqual(board.groups.map(\.notes), [[two], [one]])
        XCTAssertNotEqual(board.groups.first?.id, board.groups.last?.id)
        XCTAssertEqual(board.references.flatMap(\.notes), [one])
    }

    func testScopedFiltersRespectDisplayOverridesAndKeepSourceWhenNoGroupRemains() {
        let source = note("hub", "Hub", "has: ['[[task]]']")
        let owner = note("people/one", "Éva Lee")
        let candidate = note("task", "Résumé", """
        priority: High
        belongs_to: '[[people/one]]'
        tags: [private]
        aliases: [Secret]
        """, body: "Sprint planning")
        let library = Library(notes: [source, candidate, owner])
        let board = library.neighborhood(for: source)
        XCTAssertTrue(library.matches(candidate, query: "resume", display: []))
        XCTAssertTrue(library.matches(candidate, query: "  SPRINT  ", display: []))
        XCTAssertTrue(library.matches(candidate, query: "eva lee", display: ["Belongs to"]))
        XCTAssertFalse(library.matches(candidate, query: "secret", display: ["priority"]))
        XCTAssertFalse(library.matches(candidate, query: "people/one", display: ["belongs_to"]))
        XCTAssertEqual(board.filtered(by: "high") { _ in ["Priority"] }.notes, [source, candidate])
        XCTAssertEqual(board.filtered(by: "high") { _ in ["tags"] }.notes, [source])
        XCTAssertTrue(board.filtered(by: "no match") { _ in [] }.groups.isEmpty)
    }

    func testFirstValidNoteForDuplicatedPathsAndFreshResolutionAfterAnEdit() {
        let source = note("hub", "Hub", "belongs_to: '[[Track]]'")
        let original = note("a", "Track").dated(1)
        let duplicate = note("a", "Later").dated(8)
        let library = Library(notes: [source, original, duplicate])
        XCTAssertEqual(library.neighborhood(for: source).notes, [source, original])
        let renamed = library.replacing(note("a", "New"))
        XCTAssertEqual(renamed.neighborhood(for: source).notes, [source])
    }

    func testScopedAliasesAndUnambiguousPathSuffixesDoNotShadowExactTargets() {
        let source = note("team/area/main", "Main")
        let child = note("child", "Child", "belongs_to: '[[area/main]]'")
        let reference = note("ref", "Reference", body: "[[work/team/area/main]]")
        let library = Library(notes: [child, reference, source])
        let board = library.neighborhood(for: source, workspaceAlias: "work")
        XCTAssertEqual(board.groups.map(\.notes), [[child], [reference]])
        let exact = note("area/main", "Exact")
        XCTAssertEqual(library.replacing(exact).neighborhood(for: source, workspaceAlias: "work").notes,
                       [source, reference])
    }

    func testRelativeBacklinksTrackTheReferrersFolderAndLiveEdits() {
        let local = note("Filed/Guide book", "Guide")
        let root = note("Guide book", "Guide")
        let referrer = note("Filed/Minutes", "Minutes", body: "[[./Guide%20book.md#Intro|Go]]")
        let library = Library(notes: [referrer, root, local])
        XCTAssertEqual(library.backlinks(to: local), [referrer])
        XCTAssertEqual(library.neighborhood(for: local).notes, [local, referrer])
        XCTAssertTrue(library.backlinks(to: root).isEmpty)
        let revised = note("Filed/Minutes", "Minutes", body: "[[../Guide book.md#Intro]]")
        let updated = library.replacing(revised)
        XCTAssertTrue(updated.backlinks(to: local).isEmpty)
        XCTAssertEqual(updated.backlinks(to: root), [revised])
        XCTAssertEqual(updated.neighborhood(for: root).notes, [root, revised])
        XCTAssertTrue(updated.removing(revised).backlinks(to: root).isEmpty)
    }

    func testRelativeWikilinksNeverBorrowAnUnrelatedTitleOrEscapeTheVault() {
        let root = note("Guide", "Guide")
        let other = note("Elsewhere", "Filed/Guide")
        let source = note("Filed/Minutes", "Minutes", body: "[[./Guide]] [[../../Guide.md]]")
        let local = note("Filed/Guide", "Local")
        let library = Library(notes: [source, other, root])
        XCTAssertTrue(library.backlinks(to: root).isEmpty)
        XCTAssertTrue(library.backlinks(to: other).isEmpty)
        let original = NeighborhoodLinks(library: library, workspaceAlias: nil)
        XCTAssertNil(original.resolveDocument("./Guide", from: source.path))
        XCTAssertTrue(original.bodyCandidates("./Guide", from: source.path).isEmpty)
        let updated = library.replacing(local)
        let links = NeighborhoodLinks(library: updated, workspaceAlias: nil)
        XCTAssertEqual(links.resolveDocument("./Guide", from: source.path), local)
        XCTAssertEqual(links.bodyCandidates("./Guide", from: source.path), [local])
        XCTAssertEqual(updated.backlinks(to: local), [source])
        XCTAssertEqual(updated.neighborhood(for: local).notes, [local, source])
    }

    func testEncodedPathReevaluatesTheLiteralSpellingAfterRemoval() {
        let local = note("Filed/Guide book", "Guide")
        let literal = note("Filed/Guide%20book", "Other")
        let source = note("Filed/Minutes", "Minutes", body: "[[./Guide%20book.md]]")
        let library = Library(notes: [source, literal, local])
        XCTAssertEqual(library.backlinks(to: local), [source])
        XCTAssertTrue(library.backlinks(to: literal).isEmpty)
        let updated = library.removing(local)
        XCTAssertEqual(updated.backlinks(to: literal), [source])
        XCTAssertEqual(updated.neighborhood(for: literal).notes, [literal, source])
    }

    private func note(_ name: String, _ title: String, _ yaml: String = "",
                      body: String = "") -> Note {
        let header = yaml.isEmpty ? "" : "---\n" + yaml + "\n---\n"
        return Note(path: name + ".md", source: header + "# " + title + "\n" + body,
                    modified: Date(timeIntervalSince1970: 0))
    }
}

private extension Note {
    func dated(_ seconds: TimeInterval) -> Note {
        Note(path: path, source: source, modified: Date(timeIntervalSince1970: seconds))
    }
}
