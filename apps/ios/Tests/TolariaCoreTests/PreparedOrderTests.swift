import XCTest
@testable import TolariaCore

@MainActor
final class PreparedOrderTests: XCTestCase {
    private let slow = Note(path: "Slow.md", source: "# Slow", modified: .distantPast)

    private func note(_ name: String, _ order: Int) -> Note {
        let header = "---\r\n_favorite: true\r\n_favorite_index: \(order)\r\n---\r\n"
        return Note(path: name + ".md", source: header + "# \(name)\r\n", modified: .distantPast)
    }

    private var library: Library { Library(notes: [slow, note("A", 0), note("B", 3), note("C", 5)]) }

    private func move(in index: Library) -> ListEdit {
        .reorder(FavoriteMove(vault: "desk", notes: index.favorites, path: "C.md", offset: -1))
    }

    private func fixture(_ index: Library) throws -> OperationFixture {
        let vault = try OperationFixture()
        for row in index.notes { try vault.save(row.path, row.source) }
        return vault
    }

    func testReorderWithUnreadableSiblingPublishesOneUndoAndAcknowledgesOnlyExactResult() async throws {
        let index = library
        let vault = try fixture(index)
        defer { try? vault.close() }
        try vault.save(slow.path, Data([0xff]))
        let edit = move(in: index)
        let batch = try XCTUnwrap(ListReadBatch(edit, indexed: index))
        let prepared = try await PreparedListEdit(batch, on: vault.disk)
        let result = try await vault.operations.perform(prepared)
        XCTAssertEqual(result.changedPaths, ["B.md", "C.md"])
        XCTAssertEqual(try vault.bytes("B.md"), Data(note("B", 2).source.utf8))
        XCTAssertEqual(try vault.bytes("C.md"), Data(note("C", 1).source.utf8))
        let latest = index.replacing(note("B", 2)).replacing(note("C", 1))
        let accepted = try XCTUnwrap(result.completedSubmission)
        guard case .finished = try edit.resolve(in: "desk", library: latest, accepted: accepted, after: result) else {
            return XCTFail("Replayed accepted move")
        }
        XCTAssertThrowsError(try edit.resolve(in: "desk", library: index, accepted: accepted, after: result))
        XCTAssertThrowsError(try edit.resolve(in: "desk", library: latest, accepted: UUID(), after: result))
        let relaunched = VaultOperations(root: vault.root, home: vault.home)
        let undone = try await relaunched.undo()
        XCTAssertFalse(undone.canUndo)
        for row in index.favorites { XCTAssertEqual(try vault.bytes(row.path), Data(row.source.utf8)) }
        XCTAssertEqual(try vault.bytes(slow.path), Data([0xff]))
    }

    func testChangedMemberStopsWholeMoveEvenIfItsIndexWouldNotChange() async throws {
        for name in ["A", "B"] {
            let index = library
            let vault = try fixture(index)
            defer { try? vault.close() }
            let batch = try XCTUnwrap(ListReadBatch(move(in: index), indexed: index))
            let prepared = try await PreparedListEdit(batch, on: vault.disk)
            try vault.save(name + ".md", "# Replacement")
            do {
                try await vault.operations.perform(prepared)
                XCTFail("Moved another revision")
            } catch WorkspaceFileError.externalChange {}
            let state = try await vault.operations.recover()
            XCTAssertFalse(state.canUndo)
            XCTAssertEqual(try vault.bytes(name + ".md"), Data("# Replacement".utf8))
            XCTAssertEqual(try vault.bytes("C.md"), Data(note("C", 5).source.utf8))
        }
    }

    func testInterruptedMoveChecksUnchangedMembersOnRecoveryAndCannotRunTwice() async throws {
        let index = library
        let vault = try fixture(index)
        defer { try? vault.close() }
        let edit = move(in: index)
        let batch = try XCTUnwrap(ListReadBatch(edit, indexed: index))
        let prepared = try await PreparedListEdit(batch, on: vault.disk)
        let crash = VaultOperations(root: vault.root, home: vault.home) { _ in throw CocoaError(.fileWriteUnknown) }
        do {
            try await crash.perform(prepared)
            XCTFail("Expected an interrupted journal")
        } catch let pending as InterruptedSubmission {
            let committed = try await vault.operations.recover()
            XCTAssertEqual(committed.completedSubmission, pending.record)
            XCTAssertEqual(committed.localFlags.count, 2)
            let requests = try XCTUnwrap(edit.orderReadback)
            XCTAssertEqual(requests.count, 3)
            let rows = try await ListNoteReadback.readAll(requests, on: vault.disk, checkingBytes: false)
            let step = try edit.resolve(in: "desk", library: Library(notes: rows),
                                        accepted: pending.record, after: committed)
            guard case .finished = step else { return XCTFail("Retried the same move") }
            try vault.save("A.md", "# Replacement")
            let changed = try await ListNoteReadback.readAll(requests, on: vault.disk, checkingBytes: false)
            XCTAssertThrowsError(try edit.resolve(in: "desk", library: Library(notes: changed),
                                                  accepted: pending.record, after: committed))
            let undo = try await vault.operations.undo()
            XCTAssertFalse(undo.canUndo)
            XCTAssertEqual(try vault.bytes("A.md"), Data("# Replacement".utf8))
            XCTAssertEqual(try vault.bytes("B.md"), Data(note("B", 3).source.utf8))
            XCTAssertEqual(try vault.bytes("C.md"), Data(note("C", 5).source.utf8))
        }
    }

    func testLaterArchiveFollowsOnlyTheVerifiedMove() async throws {
        let index = library
        let vault = try fixture(index)
        defer { try? vault.close() }
        let edit = move(in: index)
        let request = ListAdmission(vault: "desk", notes: [note("B", 3)])
        let later = ListEdit.bulk(request, .archive)
        let batch = try XCTUnwrap(ListReadBatch(edit, indexed: index))
        let prepared = try await PreparedListEdit(batch, on: vault.disk)
        let receipt = try await vault.operations.perform(prepared)
        let latest = index.replacing(note("B", 2)).replacing(note("C", 1))
        let queued = try XCTUnwrap(later.following(edit, receipt: receipt, library: latest))
        XCTAssertEqual(queued.target.notes.first?.favoriteOrder, 2)
        XCTAssertNil(later.following(edit, receipt: receipt, library: index))
        XCTAssertNil(later.following(edit, receipt: receipt, library: latest.replacing(note("A", 9))))
    }

    func testOrderAndMembersReservedUntilPublication() throws {
        let index = library
        let request = move(in: index)
        let held = ListEdit.flag(FlagEdit(vault: "desk", note: slow, key: "_organized", enabled: true))
        let star = ListEdit.flag(FlagEdit(vault: "desk", note: slow, key: "_favorite", enabled: true))
        let remove = ListEdit.delete(ListAdmission(vault: "desk", notes: [note("B", 3)]))
        let jobs = try [request, held, star, remove].map { (UUID(), try XCTUnwrap(ListReadBatch($0, indexed: index))) }
        XCTAssertEqual(ListReadBatch.eligible(jobs).map(\.0), [jobs[0].0, jobs[1].0])
        XCTAssertNil(ListReadBatch(request))
        XCTAssertThrowsError(try request.resolve(in: "other", library: index))
        XCTAssertThrowsError(try request.resolve(in: "desk", library: index.replacing(note("D", 1))))
        XCTAssertThrowsError(try request.resolve(in: "desk", library: index.replacing(note("B", 7))))
    }
}
