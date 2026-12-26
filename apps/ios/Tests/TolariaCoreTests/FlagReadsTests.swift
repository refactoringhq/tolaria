import XCTest
@testable import TolariaCore

@MainActor
final class FlagReadsTests: XCTestCase {
    func testReadyNoteCanCommitWhileAnEarlierReadWaitsAndUndoFollowsDiskOrder() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let first = try setupFlag("A.md", in: fixture)
        let second = try setupFlag("B.md", in: fixture)
        let hold = AsyncStream<Void>.makeStream()
        let started = expectation(description: "First note waiting for the provider")
        let reads = FlagReads { flag, disk in
            if flag.note.path == first.note.path {
                started.fulfill()
                for await _ in hold.stream { break }
            }
            return try await PreparedFlag(flag, on: disk)
        }
        let earlier = UUID()
        let later = UUID()
        reads.start(earlier, flag: first, on: fixture.disk)
        await fulfillment(of: [started], timeout: 2)
        reads.start(later, flag: second, on: fixture.disk)
        let ready = try await reads.next()
        XCTAssertEqual(ready.id, later)
        let result = try await fixture.operations.perform(ready.value.get())
        XCTAssertEqual(result.changedPaths, [second.note.path])
        XCTAssertEqual(try fixture.bytes(first.note.path), Data(first.note.source.utf8))
        hold.continuation.finish()
        let resumed = try await reads.next()
        XCTAssertEqual(resumed.id, earlier)
        try await fixture.operations.perform(resumed.value.get())
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(first.note.path), Data(first.note.source.utf8))
        XCTAssertNotEqual(try fixture.bytes(second.note.path), Data(second.note.source.utf8))
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(second.note.path), Data(second.note.source.utf8))
    }

    func testSamePathEvenWithDifferentCaseDoesNotStartBeforeItsPredecessor() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let flag = try setupFlag("A.md", in: fixture)
        let alias = Note(path: "a.md", source: flag.note.source, modified: .now)
        let next = FlagEdit(vault: flag.vault, note: alias, key: "_archived", enabled: true)
        let queue = FlagReads()
        let first = UUID()
        queue.start(first, flag: flag, on: fixture.disk)
        queue.start(UUID(), flag: next, on: fixture.disk)
        let result = try await queue.next()
        XCTAssertEqual(result.id, first)
        do {
            _ = try await queue.next()
            XCTFail("Prepared two overlapping paths")
        } catch is CancellationError {}
    }

    func testClearingDuringPreparationCannotDeliverAnOldResultToANewVault() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let first = try setupFlag("A.md", in: fixture)
        let second = try setupFlag("B.md", in: fixture)
        let queue = FlagReads()
        queue.start(UUID(), flag: first, on: fixture.disk)
        queue.clear()
        let ticket = UUID()
        queue.start(ticket, flag: second, on: fixture.disk)
        let ready = try await queue.next()
        XCTAssertEqual(ready.id, ticket)
        let saved = try await fixture.operations.perform(ready.value.get())
        XCTAssertEqual(saved.changedPaths, [second.note.path])
    }

    func testTimeoutReturnsTheFailedSubmissionWithoutWriting() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let flag = try setupFlag("Slow.md", in: fixture)
        let queue = FlagReads(timeout: .milliseconds(5)) { edit, disk in
            try await Task.sleep(for: .seconds(30))
            return try await PreparedFlag(edit, on: disk)
        }
        let ticket = UUID()
        queue.start(ticket, flag: flag, on: fixture.disk)
        let result = try await queue.next()
        XCTAssertEqual(result.id, ticket)
        XCTAssertThrowsError(try result.value.get())
        XCTAssertEqual(try fixture.bytes(flag.note.path), Data(flag.note.source.utf8))
    }

    private func setupFlag(_ path: String, in fixture: OperationFixture) throws -> FlagEdit {
        let note = Note(path: path, source: "# Test\r\n", modified: .distantPast)
        try fixture.save(path, note.source)
        return FlagEdit(vault: "desk", note: note, key: "_organized", enabled: true)
    }
}
