import XCTest
@testable import TolariaCore

final class FavoriteOrderingTests: XCTestCase {
    let path = "Guide.markdown"
    let original = "---\r\nstatus: Ready # reviewed\r\n---\r\n# Guide\r\n"

    func testFirstFavoriteStartsAtOneAndSurvivesReopening() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, original)
        try await fixture.run(.favorites(.set(path, true)))
        let reopened = try await library(fixture)
        XCTAssertEqual(reopened.favorites.map(\.path), [path])
        XCTAssertEqual(reopened[path]?.favoriteOrder, 1)
        let relaunched = VaultOperations(root: fixture.root, home: fixture.home)
        try await relaunched.undo()
        XCTAssertEqual(try fixture.bytes(path), Data(original.utf8))
        try await relaunched.redo()
        let after = try await library(fixture)
        XCTAssertEqual(after[path]?.favoriteOrder, 1)
    }

    func testMoveAtEitherEndLeavesBytesAndUndoHistoryIntact() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, original)
        try await fixture.run(.favorites(.set(path, true)))
        let bytes = try fixture.bytes(path)
        for offset in [-1, 1] {
            let change = try await fixture.run(.favorites(.move(path, offset)))
            XCTAssertTrue(change.changedPaths.isEmpty)
            XCTAssertEqual(try fixture.bytes(path), bytes)
        }
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(path), Data(original.utf8))
    }

    func testMissingAndNegativeLegacyIndicesCannotMakeANegativeNewIndex() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("old.md", "---\n_favorite: true\n_favorite_index: -3\n---\n# Older")
        try fixture.save("other.md", "---\n_favorite: true\n---\n# Unnumbered")
        try fixture.save(path, original)
        try await fixture.run(.favorites(.set(path, true)))
        let current = try await library(fixture)
        XCTAssertEqual(current[path]?.favoriteOrder, 1)
        XCTAssertEqual(current.favorites.map(\.path), ["old.md", path, "other.md"])
    }

    func testUnfavoritingDoesNotNeedSpaceForAnotherIndex() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let source = "---\n_favorite: true\n_favorite_index: \(Int.max)\n---\n# Guide\n"
        try fixture.save(path, source)
        try await fixture.run(.favorites(.set(path, false)))
        let current = try await library(fixture)
        XCTAssertEqual(current.favorites.count, 0)
        XCTAssertNil(current[path]?.field("_favorite_index"))
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(path), Data(source.utf8))
    }

    func testAppendingUsesArchivedAndLegacyIndicesButMovingOnlyChangesVisibleFavorites() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let hidden = "---\nfavorite: true\nfavorite index: 9.5\narchived: true\n---\n# Hidden"
        try fixture.save("hidden.md", hidden)
        try fixture.save("old.md", "---\nfavorite: true\nfavorite_index: 7\n---\n# Older")
        try fixture.save("quoted.md", "---\n_favorite: true\n_favorite_index: '22'\n---\n# Text")
        try fixture.save(path, original)
        try await fixture.run(.favorites(.set(path, true)))
        let current = try await library(fixture)
        XCTAssertEqual(current[path]?.favoriteOrder, 10.5)
        XCTAssertEqual(current["old.md"]?.favoriteOrder, 7)
        XCTAssertEqual(current["quoted.md"]?.favoriteOrder, .infinity)
        try await fixture.run(.favorites(.move(path, -1)))
        let updated = try await library(fixture)
        XCTAssertEqual(updated.favorites.map(\.path), [path, "old.md", "quoted.md"])
        XCTAssertEqual(try fixture.bytes("hidden.md"), Data(hidden.utf8))
    }

    func testMovingQuotedZeroUpWritesANumericIndexAndCanBeUndone() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let old = "---\nfavorite: true\nfavorite index: '0'\n---\n# Guide"
        try fixture.save(path, old)
        try fixture.save("A.md", "---\n_favorite: true\n_favorite_index: 0\n---\n# First")
        try await fixture.run(.favorites(.move(path, -1)))
        let restarted = try await library(fixture)
        XCTAssertEqual(restarted.favorites.map(\.path), [path, "A.md"])
        XCTAssertEqual(restarted[path]?.favoriteOrder, 0)
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(path), Data(old.utf8))
    }

    func testFavoritingRepairsStaleListMetadata() async throws {
        for value in ["[1]", "'1'"] {
            let fixture = try OperationFixture()
            defer { try? fixture.close() }
            let old = "---\n_favorite: [false]\n_favorite_index: \(value)\n---\n# Guide"
            try fixture.save(path, old)
            try await fixture.run(.favorites(.set(path, true)))
            let restarted = try await library(fixture)
            XCTAssertEqual(restarted.favorites.map(\.path), [path])
            XCTAssertEqual(restarted[path]?.favoriteOrder, 1)
            try await fixture.operations.undo()
            XCTAssertEqual(try fixture.bytes(path), Data(old.utf8))
        }
    }

    func testArchivedExponentStringDoesNotPreventAppendingAFavorite() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let hidden = "---\nfavorite: true\nfavorite index: 1e20\narchived: true\n---\n# Hidden"
        try fixture.save("hidden.md", hidden)
        try fixture.save(path, original)
        try await fixture.run(.favorites(.set(path, true)))
        let restarted = try await library(fixture)
        XCTAssertEqual(restarted[path]?.favoriteOrder, 1)
        XCTAssertEqual(try fixture.bytes("hidden.md"), Data(hidden.utf8))
    }

    private func library(_ fixture: OperationFixture) async throws -> Library {
        let snapshot = try await VaultDisk(root: fixture.root, home: fixture.home).snapshot()
        let catalog = try VaultOperationCatalog(snapshot, root: fixture.root, alias: nil)
        return Library(notes: snapshot.files.compactMap { catalog.note($0.path) })
    }
}
