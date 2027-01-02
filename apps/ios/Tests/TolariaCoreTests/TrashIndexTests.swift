import Foundation
import XCTest
@testable import TolariaCore

final class TrashIndexTests: XCTestCase {
    func testSurvivesHistoryLimitAndRemainsReversibleAfterRestore() throws {
        let deletion = UUID()
        let restore = UUID()
        let item = try sample(deletion)
        var index = TrashIndex()
        let remove = TrashDelta.remove([item])
        let recover = TrashDelta.restore(item)
        index.apply(remove, record: deletion, undo: false)
        XCTAssertEqual(index.release([deletion]), [])
        index = try JSONDecoder().decode(TrashIndex.self, from: JSONEncoder().encode(index))
        XCTAssertTrue(index.contains(item))
        index.apply(recover, record: restore, undo: false)
        XCTAssertFalse(index.contains(item))
        index.apply(recover, record: restore, undo: true)
        XCTAssertTrue(index.contains(item))
        index.apply(recover, record: restore, undo: false)
        XCTAssertEqual(index.release([restore]), [restore, deletion])
        XCTAssertFalse(index.contains(item))
    }

    func testBranchingAfterUndoDoesNotLeakOrDropAnotherMemberOfABatch() throws {
        let record = UUID()
        let first = try sample(record)
        let second = try sample(record)
        let operation = TrashDelta.remove([first, second])
        var index = TrashIndex()
        index.apply(operation, record: record, undo: false)
        index.apply(operation, record: record, undo: true)
        XCTAssertFalse(index.contains(second))
        index.apply(operation, record: record, undo: false)
        let restore = UUID()
        index.apply(.restore(first), record: restore, undo: false)
        index.apply(.restore(first), record: restore, undo: true)
        XCTAssertEqual(index.release([restore]), [restore])
        XCTAssertTrue(index.contains(first))
        XCTAssertTrue(index.contains(second))
        index.forget(first)
        XCTAssertFalse(index.contains(first))
        XCTAssertTrue(index.contains(second))
        XCTAssertEqual(index.release([record]), [])
    }

    private func sample(_ record: UUID) throws -> TrashItem {
        let root = try WorkspaceDirectoryIdentity(FileManager.default.temporaryDirectory)
        return TrashItem(vault: root, record: record, archive: UUID(), path: "June.md", digest: "old")
    }
}
