import XCTest
@testable import TolariaCore

@MainActor
final class PreparedFavoriteTests: XCTestCase {
    private let target = Note(path: "Inbox/B.md", source: "# Café\r\n\r\nBody\r\n", modified: .distantPast)
    private let old = Note(path: "Old.md", source: "---\nfavorite: true\nfavorite index: 7.5\narchived: true\n---\n",
                           modified: .distantPast)
    private let slow = Note(path: "A.md", source: "# Alpha", modified: .distantPast)

    private func fixture() throws -> OperationFixture {
        let fixture = try OperationFixture()
        for row in [target, old, slow] { try fixture.save(row.path, row.source) }
        return fixture
    }

    private func star(_ row: Note, _ enabled: Bool = true) -> ListEdit {
        .flag(FlagEdit(vault: "desk", note: row, key: "_favorite", enabled: enabled))
    }

    private func batch(_ edit: ListEdit, in library: Library) throws -> ListReadBatch {
        try XCTUnwrap(ListReadBatch(edit, indexed: library))
    }

    func testStarAndUnstarWithAnUnreadableSiblingRetainOrderAndUndoBytes() async throws {
        let vault = try fixture()
        defer { try? vault.close() }
        let library = Library(notes: [target, old, slow])
        try vault.save(slow.path, Data([0xff, 0xfd]))
        let add = try batch(star(target), in: library)
        let sample = try await PreparedListEdit(add, on: vault.disk)
        let result = try await vault.operations.perform(sample)
        let saved = try await XCTUnwrap(result.localFlag).readback(on: vault.disk)
        XCTAssertEqual(saved.favoriteOrder, 8.5)
        XCTAssertEqual(saved.body, target.body)
        XCTAssertTrue(saved.favorite)
        let remove = try batch(star(saved, false), in: library.replacing(saved))
        let second = try await PreparedListEdit(remove, on: vault.disk)
        let change = try await vault.operations.perform(second)
        let removed = try await XCTUnwrap(change.localFlag).readback(on: vault.disk)
        XCTAssertFalse(removed.favorite)
        XCTAssertNil(removed.field("_favorite_index"))
        let restarted = VaultOperations(root: vault.root, home: vault.home)
        let undo = try await restarted.undo()
        XCTAssertTrue(undo.canUndo)
        XCTAssertEqual(try vault.bytes(saved.path), Data(saved.source.utf8))
        let original = try await restarted.undo()
        XCTAssertFalse(original.canUndo)
        XCTAssertEqual(try vault.bytes(target.path), Data(target.source.utf8))
        XCTAssertEqual(try vault.bytes(old.path), Data(old.source.utf8))
        XCTAssertEqual(try vault.bytes(slow.path), Data([0xff, 0xfd]))
        let redo = try await restarted.redo()
        let marked = try await XCTUnwrap(redo.localFlag).readback(on: vault.disk)
        XCTAssertEqual(marked.favoriteOrder, 8.5)
    }

    func testStarPassesAnUnrelatedReadWhileLaterStarsWaitForTheirIndex() async throws {
        let vault = try fixture()
        defer { try? vault.close() }
        let third = Note(path: "C.md", source: "# Third", modified: .now)
        try vault.save(third.path, third.source)
        let library = Library(notes: [target, slow, old, third])
        let first = ListEdit.flag(FlagEdit(vault: "desk", note: slow, key: "_organized", enabled: true))
        let pause = AsyncStream<Void>.makeStream()
        defer { pause.continuation.finish() }
        let started = expectation(description: "Provider holding the unrelated note")
        let queue = FlagReads { flag, disk in
            started.fulfill()
            for await _ in pause.stream { break }
            return try await PreparedFlag(flag, on: disk)
        }
        let held = (UUID(), try batch(first, in: library))
        let second = (UUID(), try batch(star(target), in: library))
        let last = (UUID(), try batch(star(third), in: library))
        queue.start([held, second, last], on: vault.disk)
        await fulfillment(of: [started], timeout: 2)
        let ready = try await queue.next()
        XCTAssertEqual(ready.id, second.0)
        let result = try await vault.operations.perform(ready.value.get())
        let saved = try await XCTUnwrap(result.localFlag).readback(on: vault.disk)
        XCTAssertEqual(saved.favoriteOrder, 8.5)
        let next = try batch(star(third), in: library.replacing(saved))
        queue.start([held, (last.0, next)], on: vault.disk)
        let following = try await queue.next()
        XCTAssertEqual(following.id, last.0)
        let appended = try await vault.operations.perform(following.value.get())
        let added = try await XCTUnwrap(appended.localFlag).readback(on: vault.disk)
        XCTAssertEqual(added.favoriteOrder, 9.5)
        XCTAssertEqual(try vault.bytes(slow.path), Data(slow.source.utf8))
        pause.continuation.finish()
        let resumed = try await queue.next()
        XCTAssertEqual(resumed.id, held.0)
    }

    func testWaitingStarReservesBothItsPathAndFavoriteOrder() throws {
        let library = Library(notes: [slow, target, old])
        let organize = ListEdit.flag(FlagEdit(vault: "desk", note: slow, key: "_organized", enabled: true))
        let group = ListAdmission(vault: "desk", notes: [target])
        let deletion = ListEdit.delete(ListAdmission(vault: "desk", notes: [old]))
        let input = [organize, star(slow), star(target), ListEdit.bulk(group, .archive), deletion]
        let jobs = try input.map { (UUID(), try batch($0, in: library)) }
        XCTAssertEqual(ListReadBatch.eligible(jobs).map(\.0), [jobs[0].0])
        XCTAssertNil(ListReadBatch(star(target)))
    }

    func testReplacementOrAnotherRootCannotInheritAPreparedStar() async throws {
        let original = try fixture()
        defer { try? original.close() }
        let other = try fixture()
        defer { try? other.close() }
        let library = Library(notes: [target, old])
        let request = try batch(star(target), in: library)
        let sample = try await PreparedListEdit(request, on: original.disk)
        XCTAssertThrowsError(try sample.plan(in: other.root))
        let replacement = target.source.decomposedStringWithCanonicalMapping
        try original.save(target.path, replacement)
        do {
            try await original.operations.perform(sample)
            XCTFail("Published after a byte change")
        } catch WorkspaceFileError.externalChange {}
        do {
            _ = try await PreparedListEdit(request, on: original.disk)
            XCTFail("Prepared a replacement")
        } catch WorkspaceFileError.externalChange {}
        let state = try await original.operations.recover()
        XCTAssertFalse(state.canUndo)
        XCTAssertEqual(try original.bytes(target.path), Data(replacement.utf8))
    }

    func testStarCannotFollowAnIdenticallyNamedNoteInsideACaseRenamedFolder() async throws {
        let vault = try fixture()
        defer { try? vault.close() }
        let library = Library(notes: [slow, target, old])
        let request = try batch(star(target), in: library)
        let sample = try await PreparedListEdit(request, on: vault.disk)
        try FileManager.default.moveItem(at: vault.root.appending(path: "Inbox"),
                                         to: vault.root.appending(path: "inbox"))
        do {
            try await vault.operations.perform(sample)
            XCTFail("Star followed a renamed folder")
        } catch {
            XCTAssertEqual(try vault.bytes("inbox/B.md"), Data(target.source.utf8))
        }
        let status = try await vault.operations.recover()
        XCTAssertFalse(status.canUndo)
    }

    func testBulkActionFollowsOnlyTheVerifiedStarAndRetryRejectsReplacedBytes() async throws {
        let vault = try fixture()
        defer { try? vault.close() }
        let library = Library(notes: [slow, target, old])
        let first = star(target)
        let add = try batch(first, in: library)
        let sample = try await PreparedListEdit(add, on: vault.disk)
        let receipt = try await vault.operations.perform(sample)
        let accepted = try XCTUnwrap(receipt.completedSubmission)
        let marked = try await XCTUnwrap(receipt.localFlag).readback(on: vault.disk)
        let group = ListAdmission(vault: "desk", notes: [target, slow])
        let archive = ListEdit.bulk(group, .archive)
        let updated = library.replacing(marked)
        let next = try XCTUnwrap(archive.following(first, receipt: receipt, library: updated))
        XCTAssertTrue(next.target.current(in: "desk", library: updated))
        let changed = marked.revised(source: marked.source + "External", modified: .now)
        let stale = updated.replacing(changed)
        XCTAssertNil(archive.following(first, receipt: receipt, library: stale))
        XCTAssertThrowsError(try first.resolve(in: "desk", library: stale, accepted: accepted, after: receipt))
        let step = try first.resolve(in: "desk", library: updated, accepted: accepted, after: receipt)
        guard case .finished = step else { return XCTFail("Replayed an accepted favorite") }
    }
}
