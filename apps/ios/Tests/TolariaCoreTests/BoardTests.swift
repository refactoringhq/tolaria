import XCTest
@testable import TolariaCore

final class BoardTests: XCTestCase {
    let source = """
    collection: builtin:all
    presentation:
      type: kanban
      properties: [Rating, Budget]
      columnOrder: [Open, Closed, Scheduled]
      collapsedColumns: [Closed]
      hiddenColumns: [Deferred]
      showEmptyColumns: true
    """

    func testReadCanonicalBoardAndRespectConfiguredOrderVisibilityAndEmptyColumns() throws {
        let board = try XCTUnwrap(KanbanLayouts([layout(source)])[.all])
        XCTAssertEqual(board.properties, ["Rating", "Budget"])
        let cards = ["Zulu", "Open", "Closed", "", "Alpha", "Open", "Deferred"]
        let notes = cards.enumerated().map { note("\($0.offset)", "status: \($0.element)") }
        let columns = board.columns(notes)
        XCTAssertEqual(columns.map(\.id), ["Open", "Closed", "Scheduled", "Alpha", "Zulu", ""])
        XCTAssertEqual(columns.first?.notes.map(\.title), ["1", "5"])
        XCTAssertEqual(columns.filter(\.collapsed).map(\.id), ["Closed"])
        XCTAssertEqual(columns.first { $0.id == "Scheduled" }?.notes.count, 0)
    }

    func testEmbeddedBoardUsesExactGroupKeyAndPreservesMissingBucket() throws {
        let view = try SavedView(path: "views/example.yml", source: """
        name: Example
        presentation: {type: kanban, groupBy: Genre, columnOrder: [Unused, ""]}
        """)
        let board = try XCTUnwrap(view.board)
        let notes = [note("Book", "Genre: [Fiction, Comedy]"), note("Film", "genre: Comedy")]
        let columns = board.columns(notes)
        XCTAssertEqual(columns.map(\.id), ["", "Fiction, Comedy"])
        XCTAssertEqual(columns.first?.notes.map(\.title), ["Film"])
        XCTAssertEqual(board.columns([]).map(\.id), [""])
    }

    func testLayoutPathsMatchDesktopUtf8Base64URLConvention() {
        XCTAssertEqual(CollectionScope.all.layoutKey, "builtin:all")
        XCTAssertEqual(CollectionScope.inbox.layoutKey, "builtin:inbox")
        XCTAssertEqual(CollectionScope.archive.layoutKey, "builtin:archived")
        XCTAssertEqual(CollectionScope.type("Note").layoutKey, "type:Note")
        XCTAssertNil(CollectionScope.view("Note").layoutKey)
        let key = "folder:Notes/✨"
        let content = source.replacingOccurrences(of: "builtin:all", with: key)
        let file = layout(content, "layouts/Zm9sZGVyOk5vdGVzL-KcqA.yml")
        XCTAssertNotNil(KanbanLayouts([file])[.folder("Notes/✨")])
    }

    func testIgnoreOversizeMalformedWrongCollectionAndUnrecognizedLayouts() {
        let files = [
            layout(source + String(repeating: " ", count: 32_768)),
            layout(source + "\ncollection: builtin:all"),
            layout(source.replacingOccurrences(of: "kanban", with: "list")),
            layout(source.replacingOccurrences(of: "all", with: "inbox")),
            layout(source, "layouts/ignored.yml"),
            layout("presentation: [")
        ]
        for file in files { XCTAssertNil(KanbanLayouts([file])[.all]) }
    }

    private func layout(_ source: String, _ path: String = "layouts/YnVpbHRpbjphbGw.yml") -> VaultFile {
        VaultFile(path: path, source: source, modified: .distantPast)
    }

    private func note(_ title: String, _ fields: String) -> Note {
        Note(path: "\(title).md", source: "---\n\(fields)\n---\n# \(title)", modified: .distantPast)
    }
}
