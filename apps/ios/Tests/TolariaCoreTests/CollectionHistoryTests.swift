import XCTest
@testable import TolariaCore

final class CollectionHistoryTests: XCTestCase {
    func testPastAndFutureFollowRenamedDefinitionsAndPreserveSelection() throws {
        var history = NavigationHistory()
        history.visit(Location(scope: .type("Essay"), path: "plan.md", archived: true))
        history.visit(Location(scope: .inbox, path: "inbox.md"))
        history.visit(Location(scope: .view("Ideas"), path: "next.md"))
        _ = history.back()
        let old = try CollectionNames(types: [definition("Essay", path: "types/Essay.md")],
                                      views: [view("Ideas", path: "views/ideas.yaml")])
        let updated = try CollectionNames(types: [definition("Draft", path: "types/Draft.md")],
                                          views: [view("Backlog", path: "views/ideas.yaml")])
        history.reconcile(moved: ["plan.md": "book.md", "types/Essay.md": "types/Draft.md"], deleted: [])
        history.relabel(old.changes(to: updated, moved: ["types/Essay.md": "types/Draft.md"]))
        XCTAssertEqual(history.back(), Location(scope: .type("Draft"), path: "book.md", archived: true))
        XCTAssertEqual(history.forward(), Location(scope: .inbox, path: "inbox.md"))
        XCTAssertEqual(history.forward(), Location(scope: .view("Backlog"), path: "next.md"))
    }

    func testDuplicateViewNamesDisambiguateByPathAndDeletedViewsReturnToAllNotes() throws {
        var history = NavigationHistory()
        let left = try view("Ideas", path: "views/left.yml")
        let right = try view("Ideas", path: "views/right.yml")
        let old = CollectionNames(types: [], views: [left])
        let ambiguous = CollectionNames(types: [], views: [left, right])
        history.visit(Location(scope: .view("Ideas"), path: "idea.md", archived: true))
        history.relabel(old.changes(to: ambiguous, moved: [:]))
        XCTAssertEqual(history.current?.scope, .view(left.path))
        let surviving = CollectionNames(types: [], views: [right])
        history.relabel(ambiguous.changes(to: surviving, moved: [:]))
        XCTAssertEqual(history.current, Location(scope: .all, path: "idea.md"))
    }

    private func view(_ title: String, path: String) throws -> SavedView {
        try SavedView(path: path, source: "name: " + title + "\n")
    }

    private func definition(_ title: String, path: String) throws -> TypeDefinition {
        let text = "---\ntype: Type\n---\n# " + title
        return try XCTUnwrap(TypeDefinition(Note(path: path, source: text, modified: .distantPast)))
    }
}
