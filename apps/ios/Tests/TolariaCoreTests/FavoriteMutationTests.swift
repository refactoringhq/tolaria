import XCTest
@testable import TolariaCore

final class FavoriteMutationTests: XCTestCase {
    let firstNote = "---\n_favorite: true\n_favorite_index: 7\n---\n# Duplicate\n"
    let secondNote = "---\n_favorite: true\n_favorite_index: 12\n---\n# Duplicate\n"

    func testAppendingThenRemovingFavoriteOnlyTouchesItsTwoKeys() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", firstNote)
        let raw = "---\nstatus: Ready # reviewed\n---\n# Other\n"
        try fixture.save("other.md", raw)
        try await fixture.run(.favorites(.set("other.md", true)))
        let appended = try await fixture.disk.read("other.md")
        XCTAssertTrue(appended.contains("_favorite: true"))
        XCTAssertTrue(appended.contains("_favorite_index: 8"))
        try await fixture.run(.favorites(.set("other.md", false)))
        XCTAssertEqual(try fixture.bytes("other.md"), Data(raw.utf8))
    }

    func testMovingDuplicateTitleUsesPathsAndUndoRestoresOriginalIndices() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", firstNote)
        try fixture.save("B.md", secondNote)
        let change = try await fixture.run(.favorites(.move("B.md", -1)))
        XCTAssertEqual(change.changedPaths, ["A.md", "B.md"])
        let first = try await fixture.disk.read("B.md")
        let second = try await fixture.disk.read("A.md")
        XCTAssertTrue(first.contains("_favorite_index: 0"))
        XCTAssertTrue(second.contains("_favorite_index: 1"))
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes("A.md"), Data(firstNote.utf8))
        XCTAssertEqual(try fixture.bytes("B.md"), Data(secondNote.utf8))
    }
}
