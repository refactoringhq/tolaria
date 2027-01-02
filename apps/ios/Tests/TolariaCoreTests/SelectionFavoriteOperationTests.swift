import XCTest
@testable import TolariaCore

final class SelectionFavoriteOperationTests: XCTestCase {
    func testOneUndoRestoresEverySelectedFileAndLeavesTheOldStarAlone() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let text = "---\nstatus: Pending # keep\n---\n# Plan\n"
        let favorite = "---\n_favorite: true\n_favorite_index: 7\n---\n# Plan\n"
        let notes = ["B.md", "Prior.md", "A.md"].map {
            Note(path: $0, source: $0 == "Prior.md" ? favorite : text, modified: .distantPast)
        }
        for note in notes { try fixture.save(note.path, note.source) }
        let change = try await fixture.run(.favorites(.selection(notes, true)))
        XCTAssertEqual(change.changedPaths, ["A.md", "B.md"])
        XCTAssertEqual(try fixture.bytes("Prior.md"), Data(favorite.utf8))
        let first = try await fixture.disk.read("B.md")
        let second = try await fixture.disk.read("A.md")
        XCTAssertTrue(first.contains("_favorite_index: 8"))
        XCTAssertTrue(second.contains("_favorite_index: 9"))
        try await fixture.operations.undo()
        for note in notes { XCTAssertEqual(try fixture.bytes(note.path), Data(note.source.utf8)) }
    }
}
