import XCTest
@testable import TolariaCore

@MainActor
final class TrashSelectionRecoveryTests: XCTestCase {
    func testConflictPreservesEarlierRestoresAndUndoRemovesOneAtATime() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let paths = ["A.md", "B.md", "Taken.md"]
        for path in paths { try fixture.save(path, "# Original \(path)\r\n") }
        try await fixture.run(.bulk(paths: paths, action: .delete))
        let operations = fixture.operations
        let archived = try await operations.trashItems()
        let items = try paths.map { path in try XCTUnwrap(archived.first { $0.path == path }) }
        let selection = TrashSelection(items)
        selection.toggleAll()
        try fixture.save("Taken.md", "# Replacement")
        await selection.restore(prepare: {}, destination: { item in
            let target = try await operations.trashDestination(item)
            return target.reason == .original ? target.path : nil
        }, write: { item in
            try await operations.restoreTrash(item, to: item.path)
        }, refresh: { _ in })
        XCTAssertEqual(selection.stopped, items[2])
        XCTAssertEqual(selection.remaining, [items[2]])
        XCTAssertEqual(try fixture.bytes("A.md"), Data("# Original A.md\r\n".utf8))
        XCTAssertEqual(try fixture.bytes("B.md"), Data("# Original B.md\r\n".utf8))
        XCTAssertEqual(try fixture.bytes("Taken.md"), Data("# Replacement".utf8))
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        try await reopened.undo()
        XCTAssertTrue(fixture.exists("A.md"))
        XCTAssertFalse(fixture.exists("B.md"))
        try await reopened.undo()
        XCTAssertFalse(fixture.exists("A.md"))
        XCTAssertEqual(try fixture.bytes("Taken.md"), Data("# Replacement".utf8))
        let remaining = try await reopened.trashItems()
        XCTAssertEqual(Set(remaining), Set(items))
    }
}
