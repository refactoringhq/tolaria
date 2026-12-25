import XCTest
@testable import TolariaCore

final class LibraryTests: XCTestCase {
    let written = Date(timeIntervalSince1970: 123)

    func testScopeFiltersByPathBoundaryAndArchiveState() {
        let notes = [
            note("Trips/a.md"), note("Trip/a.md"), note("Trip/Paris/b.md", "_archived: true"),
            note("Trip/Paris/c.md", "_organized: true"), note("Type.md", "type: Type"),
            note("attachments/file.md", "_organized: true")
        ]
        let library = Library(notes: notes)
        XCTAssertEqual(library.members(of: .all).count, 4)
        XCTAssertEqual(library.members(of: .folder("Trip")).count, 2)
        XCTAssertEqual(library.members(of: .folder("Trip"), archived: true).map(\.path), ["Trip/Paris/b.md"])
        XCTAssertEqual(library.members(of: .inbox).count, 2)
        XCTAssertEqual(library.members(of: .archive).count, 1)
    }

    func testQuickOpenRanksAndLimitsMatches() {
        let others = (0...23).map { note("\($0).md", body: "# Café \($0)") }
        let library = Library(notes: others + [note("notes/a.md", body: "# Café")])
        XCTAssertEqual(library.quickOpen("cafe").first?.id, "notes/a.md")
        XCTAssertEqual(library.quickOpen("cafe").count, 16)
        XCTAssertEqual(library.quickOpen("cf2").first?.id, "2.md")
        XCTAssertEqual(library.quickOpen(" ").count, 0)
    }

    func testLinksRequireUnambiguousDestination() {
        let notes = [
            note("Trip/lake.md", body: "# Lago"),
            note("Other/lake.md", body: "# Mirror"),
            note("Trip/a.md", body: "See [[Trip/lake|Lago]]")
        ]
        let library = Library(notes: notes)
        XCTAssertNil(library.resolve("lake"))
        XCTAssertEqual(library.resolve("Lago")?.path, "Trip/lake.md")
        XCTAssertEqual(library.resolve("Trip/lake.md#heading|text")?.path, "Trip/lake.md")
        XCTAssertEqual(library.backlinks(to: notes[0]).map(\.path), ["Trip/a.md"])
    }

    func testDistinctSelectionHistoryRetainsScopeAndInvalidatesFuture() {
        var history = NavigationHistory()
        history.visit(.init(scope: .inbox, path: "a.md"))
        history.visit(.init(scope: .inbox, path: "a.md"))
        history.visit(.init(scope: .all, path: "b.md"))
        XCTAssertEqual(history.back()?.path, "a.md")
        XCTAssertEqual(history.forward()?.scope, .all)
        XCTAssertEqual(history.back()?.scope, .inbox)
        history.visit(.init(scope: .type("Person"), path: nil))
        XCTAssertNil(history.forward())
        for index in 0...200 { history.visit(.init(scope: .all, path: "\(index)")) }
        XCTAssertEqual((0...200).compactMap { _ in history.back() }.count, 100)
    }

    func testDeepLinkUsesAnEncodedVaultRelativePath() throws {
        let path = "Notes/a #🥑%.md"
        let url = try XCTUnwrap(NoteLink(vault: "my-vault", path: path)?.url)
        XCTAssertEqual(NoteLink(url: url)?.path, path)
        XCTAssertNil(NoteLink(vault: "foo", path: "../outside"))
        XCTAssertNil(NoteLink(vault: "foo", path: "//file.md"))
        XCTAssertNil(NoteLink(url: try XCTUnwrap(URL(string: "tolaria://foo/%2e%2e%2Foutside"))))
    }

    private func note(_ path: String, _ yaml: String = "type: Note", body: String = "Some content") -> Note {
        Note(path: path, source: "---\n\(yaml)\n---\n\(body)", modified: written)
    }
}
