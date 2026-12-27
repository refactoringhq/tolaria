import XCTest
@testable import TolariaCore

@MainActor
final class FlagBatchTests: XCTestCase {
    private func group(_ notes: [Note], _ action: VaultBulkAction = .organize) throws -> FlagBatch {
        try XCTUnwrap(FlagBatch(.bulk(ListAdmission(vault: "desk", notes: notes), action)))
    }

    private func notes(_ paths: [String], in fixture: OperationFixture) throws -> [Note] {
        try paths.map { path in
            let note = Note(path: path, source: "# \(path)\r\n", modified: .distantPast)
            try fixture.save(path, note.source)
            return note
        }
    }

    func testDisjointBatchCanFinishWhileOverlapsWaitInSubmissionOrder() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let rows = try notes(["A.md", "B.md", "C.md", "D.md"], in: fixture)
        let hold = AsyncStream<Void>.makeStream()
        defer { hold.continuation.finish() }
        let started = expectation(description: "Both members started")
        started.expectedFulfillmentCount = 2
        let queue = FlagReads { flag, disk in
            if flag.key == "_organized", ["A.md", "B.md"].contains(flag.note.path) { started.fulfill() }
            if flag.note.path == "A.md" { for await _ in hold.stream { break } }
            return try await PreparedFlag(flag, on: disk)
        }
        let first = (UUID(), ListReadBatch.flags(try group([rows[1], rows[0]])))
        let overlap = (UUID(), ListReadBatch.flags(try group([rows[0], rows[2]], .archive)))
        let dependent = (UUID(), ListReadBatch.flags(try group([rows[2]])))
        let independent = (UUID(), ListReadBatch.flags(try group([rows[3]])))
        let jobs = [first, overlap, dependent, independent]
        queue.start(jobs, on: fixture.disk)
        await fulfillment(of: [started], timeout: 2)
        queue.start(jobs, on: fixture.disk)
        let ready = try await queue.next()
        XCTAssertEqual(ready.id, independent.0)
        let saved = try await fixture.operations.perform(ready.value.get())
        XCTAssertEqual(saved.changedPaths, ["D.md"])
        XCTAssertEqual(try fixture.bytes("B.md"), Data(rows[1].source.utf8))
        hold.continuation.finish()
        let next = try await queue.next()
        XCTAssertEqual(next.id, first.0)
        let plan = try next.value.get().plan(in: fixture.root)
        XCTAssertEqual(plan.edits.map(\.path), ["B.md", "A.md"])
        queue.start([overlap, dependent], on: fixture.disk)
        let third = try await queue.next()
        XCTAssertEqual(third.id, overlap.0)
        queue.start([dependent], on: fixture.disk)
        let last = try await queue.next()
        XCTAssertEqual(last.id, dependent.0)
    }

    func testArchiveUndoAndRedoReadBackBothFilesWithoutAnUnrelatedUnreadableSibling() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let rows = try notes(["B.md", "Folder/A.md"], in: fixture)
        try fixture.save("Other.md", Data([0xff, 0xfd]))
        let batch = try group(rows, .archive)
        XCTAssertEqual(batch.paths, ["b.md", "folder/a.md"])
        let sample = try await PreparedFlag(batch, on: fixture.disk)
        let saved = try await fixture.operations.perform(sample)
        XCTAssertEqual(saved.changedPaths, Set(rows.map(\.path)))
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        let undo = try await reopened.undo()
        XCTAssertFalse(undo.canUndo)
        let originals = try await ListNoteReadback.readAll(undo.localFlags, on: fixture.disk)
        XCTAssertEqual(originals.map(\.source), rows.map(\.source))
        for row in rows { XCTAssertEqual(try fixture.bytes(row.path), Data(row.source.utf8)) }
        let redo = try await reopened.redo()
        let archived = try await ListNoteReadback.readAll(redo.localFlags, on: fixture.disk)
        XCTAssertEqual(archived.map(\.archived), [true, true])
        let restore = try await PreparedFlag(group(archived, .restore), on: fixture.disk)
        let restored = try await reopened.perform(restore)
        let live = try await ListNoteReadback.readAll(restored.localFlags, on: fixture.disk)
        XCTAssertEqual(live.map(\.archived), [false, false])
        XCTAssertEqual(try fixture.bytes("Other.md"), Data([0xff, 0xfd]))
    }

    func testChangedMemberRejectsTheEntireBatchBeforeAndAfterReading() async throws {
        try await assertRejectsReplacement("# Replacement") { .flags(try group($0)) }
    }

    private func assertRejectsReplacement(
        _ replacement: String, batchFor: ([Note]) throws -> ListReadBatch
    ) async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let rows = try notes(["A.md", "B.md"], in: fixture)
        let batch = try batchFor(rows)
        let sample = try await PreparedListEdit(batch, on: fixture.disk)
        try fixture.save("B.md", replacement)
        do {
            try await fixture.operations.perform(sample)
            XCTFail("Published after a target changed")
        } catch WorkspaceFileError.externalChange {}
        do {
            _ = try await PreparedListEdit(batch, on: fixture.disk)
            XCTFail("Prepared a replacement")
        } catch WorkspaceFileError.externalChange {}
        let state = try await fixture.operations.recover()
        XCTAssertFalse(state.canUndo)
        XCTAssertEqual(try fixture.bytes("A.md"), Data(rows[0].source.utf8))
        XCTAssertEqual(try fixture.bytes("B.md"), Data(replacement.utf8))
    }

    func testRecoveryAcknowledgesAnInterruptedBatchOnceAndUndoRestoresEveryByte() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let rows = try notes((0..<13).map { "Item\($0).md" }, in: fixture)
        let sample = try await PreparedFlag(group(rows), on: fixture.disk)
        let crash = VaultOperations(root: fixture.root, home: fixture.home) { _ in throw CocoaError(.fileWriteUnknown) }
        do {
            try await crash.perform(sample)
            XCTFail("No interruption recorded")
        } catch let pending as InterruptedSubmission {
            let saved = try await fixture.operations.recover()
            XCTAssertEqual(saved.completedSubmission, pending.record)
            let current = try await ListNoteReadback.readAll(saved.localFlags, on: fixture.disk)
            XCTAssertEqual(current.map(\.path), rows.map(\.path))
            XCTAssertTrue(current.allSatisfy(\.organized))
            let action = ListEdit.bulk(ListAdmission(vault: "desk", notes: rows), .organize)
            let step = try action.resolve(in: "desk", library: Library(notes: current),
                                          accepted: pending.record, after: saved)
            guard case .finished = step else { return XCTFail("Attempted a second submission") }
            let undo = try await fixture.operations.undo()
            XCTAssertFalse(undo.canUndo)
            for row in rows { XCTAssertEqual(try fixture.bytes(row.path), Data(row.source.utf8)) }
        }
    }

    func testRevalidationCoversAnUnchangedMemberAndCaseAliases() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let original = try notes(["B.md", "A.md"], in: fixture)
        let text = try original[0].setting("_organized", to: "true")
        let current = Note(path: "B.md", source: text, modified: .now)
        try fixture.save(current.path, text)
        let sample = try await PreparedFlag(group([original[1], current]), on: fixture.disk)
        XCTAssertEqual(try sample.plan(in: fixture.root).edits.map(\.path), ["A.md"])
        try fixture.save("B.md", "# Replacement")
        do {
            try await fixture.operations.perform(sample)
            XCTFail("Missed a replacement outside the edits")
        } catch WorkspaceFileError.externalChange {}
        let alias = Note(path: "a.md", source: original[1].source, modified: .now)
        do {
            _ = try await PreparedFlag(group([original[1], alias]), on: fixture.disk)
            XCTFail("Prepared two revisions of the same path")
        } catch WorkspaceFileError.invalidPath {}
        XCTAssertEqual(try fixture.bytes("A.md"), Data(original[1].source.utf8))
    }

    func testQueuedEditsFollowOnlyVerifiedOverlappingMembersInBothDirections() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let rows = try notes(["A.md", "B.md"], in: fixture)
        let first = ListEdit.flag(FlagEdit(vault: "desk", note: rows[0], key: "_organized", enabled: true))
        let pair = ListEdit.bulk(ListAdmission(vault: "desk", notes: rows), .archive)
        let one = try await PreparedFlag(XCTUnwrap(FlagBatch(first)), on: fixture.disk)
        let receipt = try await fixture.operations.perform(one)
        let saved = try await ListNoteReadback.readAll(receipt.localFlags, on: fixture.disk)
        let current = Library(notes: saved + [rows[1]])
        let changed = saved[0].revised(source: saved[0].source + "newer", modified: .now)
        XCTAssertNil(pair.following(first, receipt: receipt, library: current.replacing(changed)))
        let next = try XCTUnwrap(pair.following(first, receipt: receipt, library: current))
        XCTAssertTrue(next.target.current(in: "desk", library: current))
        let second = try await PreparedFlag(XCTUnwrap(FlagBatch(next)), on: fixture.disk)
        let both = try await fixture.operations.perform(second)
        let archived = try await ListNoteReadback.readAll(both.localFlags, on: fixture.disk)
        let final = Library(notes: archived)
        let later = ListEdit.flag(FlagEdit(vault: "desk", note: rows[1], key: "_organized", enabled: true))
        let other = ListEdit.flag(FlagEdit(vault: "elsewhere", note: rows[1], key: "_organized", enabled: true))
        XCTAssertNil(other.following(next, receipt: both, library: final))
        let last = try XCTUnwrap(later.following(next, receipt: both, library: final))
        let third = try await PreparedFlag(XCTUnwrap(FlagBatch(last)), on: fixture.disk)
        let savedLast = try await fixture.operations.perform(third)
        let live = try await ListNoteReadback.readAll(savedLast.localFlags, on: fixture.disk)
        XCTAssertTrue(live[0].organized && live[0].archived)
        for _ in 0..<3 { try await fixture.operations.undo() }
        for row in rows { XCTAssertEqual(try fixture.bytes(row.path), Data(row.source.utf8)) }
    }

    func testUnreadableLastMemberLeavesAMixedSelectionUntouchedUntilRetry() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        var rows = try notes(["Current.md", "Marsh.md", "Pond.md"], in: fixture)
        let text = try rows[0].setting("_organized", to: "true")
        rows[0] = rows[0].revised(source: text, modified: .now)
        try fixture.save(rows[0].path, text)
        let batch = try group(rows)
        let invalid = Data([0xff, 0xfd])
        try fixture.save(rows[2].path, invalid)
        do {
            _ = try await PreparedFlag(batch, on: fixture.disk)
            XCTFail("Accepted unreadable bytes")
        } catch CocoaError.fileReadInapplicableStringEncoding {}
        let state = try await fixture.operations.recover()
        XCTAssertFalse(state.canUndo)
        for row in rows.prefix(2) { XCTAssertEqual(try fixture.bytes(row.path), Data(row.source.utf8)) }
        XCTAssertEqual(try fixture.bytes(rows[2].path), invalid)
        try fixture.save(rows[2].path, rows[2].source)
        let retry = try await PreparedFlag(batch, on: fixture.disk)
        let saved = try await fixture.operations.perform(retry)
        XCTAssertEqual(saved.changedPaths, ["Marsh.md", "Pond.md"])
        let undo = try await fixture.operations.undo()
        XCTAssertFalse(undo.canUndo)
        for row in rows { XCTAssertEqual(try fixture.bytes(row.path), Data(row.source.utf8)) }
    }

    func testSharedMutationsAndDeletionCannotUseTheFlagShortcut() {
        let row = Note(path: "A.md", source: "Body", modified: .now)
        let request = ListAdmission(vault: "desk", notes: [row])
        XCTAssertNil(FlagBatch(.delete(request)))
        XCTAssertNil(FlagBatch(.bulk(request, .delete)))
        XCTAssertNil(FlagBatch(.flag(FlagEdit(vault: "desk", note: row, key: "_favorite", enabled: true))))
    }
}

extension FlagBatchTests {
    private func deletion(_ notes: [Note]) throws -> ListReadBatch {
        try XCTUnwrap(ListReadBatch(.delete(ListAdmission(vault: "desk", notes: notes))))
    }

    func testDeletionReservesEveryPathAndCanPassADisjointSwipe() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let rows = try notes(["A.md", "B.md", "C.md", "D.md"], in: fixture)
        let hold = AsyncStream<Void>.makeStream()
        defer { hold.continuation.finish() }
        let queue = FlagReads { flag, disk in
            if flag.note.path == "A.md" { for await _ in hold.stream { break } }
            return try await PreparedFlag(flag, on: disk)
        }
        let first = (UUID(), ListReadBatch.flags(try group([rows[0]])))
        let blocked = (UUID(), try deletion([rows[1], rows[0]]))
        let dependent = (UUID(), try deletion([rows[1]]))
        let free = (UUID(), try deletion([rows[3], rows[2]]))
        queue.start([first, blocked, dependent, free], on: fixture.disk)
        let ready = try await queue.next()
        XCTAssertEqual(ready.id, free.0)
        let change = try await fixture.operations.perform(ready.value.get())
        XCTAssertEqual(change.deleted, ["C.md", "D.md"])
        XCTAssertTrue(change.localFlags.isEmpty)
        hold.continuation.finish()
        let next = try await queue.next()
        XCTAssertEqual(next.id, first.0)
        try await fixture.operations.perform(next.value.get())
        queue.start([blocked, dependent], on: fixture.disk)
        let stale = try await queue.next()
        XCTAssertEqual(stale.id, blocked.0)
        XCTAssertThrowsError(try stale.value.get())
        XCTAssertTrue(fixture.exists("B.md"))
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        try await reopened.undo()
        XCTAssertFalse(fixture.exists("C.md"))
        try await reopened.undo()
        for row in rows { XCTAssertEqual(try fixture.bytes(row.path), Data(row.source.utf8)) }
    }

    func testChangedConfirmedBytesRejectTheWholeDeletionAndRetry() async throws {
        try await assertRejectsReplacement("# B.md\n", batchFor: deletion)
    }

    func testConfirmedDeletionRecoversOnceWithAnUnreadableSiblingAndUndoesAsOne() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let rows = try notes(["A.md", "Folder/B.md"], in: fixture)
        try fixture.save("Other.md", Data([0xff]))
        let edit = ListEdit.delete(ListAdmission(vault: "desk", notes: rows))
        let sample = try await PreparedListEdit(deletion(rows), on: fixture.disk)
        let crash = VaultOperations(root: fixture.root, home: fixture.home) { _ in throw CocoaError(.fileWriteUnknown) }
        do {
            try await crash.perform(sample)
            XCTFail("Missing interrupted deletion")
        } catch let pending as InterruptedSubmission {
            let saved = try await fixture.operations.recover()
            XCTAssertEqual(saved.completedSubmission, pending.record)
            let step = try edit.resolve(in: "desk", library: Library(notes: []), accepted: pending.record, after: saved)
            guard case .finished = step else { return XCTFail("Attempted a second submission") }
            let undo = try await fixture.operations.undo()
            XCTAssertFalse(undo.canUndo)
            for row in rows { XCTAssertEqual(try fixture.bytes(row.path), Data(row.source.utf8)) }
            try await fixture.operations.redo()
            for row in rows { XCTAssertFalse(fixture.exists(row.path)) }
            XCTAssertEqual(try fixture.bytes("Other.md"), Data([0xff]))
        }
    }

    func testDeletionReadbackIgnoresUnrelatedDamageAndKeepsARecreatedNote() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let rows = try notes(["A.md", "B.md", "C.md"], in: fixture)
        let original = Library(notes: rows, assets: ["image.png"])
        try fixture.save("A.md", Data([0xff]))
        let sample = try await PreparedListEdit(deletion(Array(rows.dropFirst())), on: fixture.disk)
        let change = try await fixture.operations.perform(sample)
        XCTAssertEqual(change.noteRemovalPaths, ["B.md", "C.md"])
        let removed = try await original.refreshing(change.noteRemovalPaths, on: fixture.disk)
        XCTAssertEqual(removed.notes.map(\.path), ["A.md"])
        XCTAssertNotNil(removed.fileSearch["image.png"])
        let undo = try await fixture.operations.undo()
        let restored = try await removed.refreshing(undo.noteRemovalPaths, on: fixture.disk)
        XCTAssertEqual(restored.notes.count, 3)
        let redo = try await fixture.operations.redo()
        try fixture.save("B.md", "# New note")
        let current = try await restored.refreshing(redo.noteRemovalPaths, on: fixture.disk)
        XCTAssertEqual(current["B.md"]?.source, "# New note")
        XCTAssertNil(current["C.md"])
        XCTAssertEqual(current["A.md"]?.source, rows[0].source)
    }

    func testDeletionCannotFollowACaseOnlyRenameAfterConfirmation() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let rows = try notes(["Folder/B.md"], in: fixture)
        let sample = try await PreparedListEdit(deletion(rows), on: fixture.disk)
        let newPath = "folder/B.md"
        try FileManager.default.moveItem(at: fixture.root.appending(path: "Folder"),
                                         to: fixture.root.appending(path: "folder"))
        do {
            try await fixture.operations.perform(sample)
            XCTFail("Followed a renamed directory")
        } catch {
            XCTAssertTrue(fixture.exists(newPath))
        }
        let state = try await fixture.operations.recover()
        XCTAssertFalse(state.canUndo)
        let current = Library(notes: rows)
        do {
            let update = try await current.refreshing(["Folder/B.md"], on: fixture.disk)
            XCTAssertNil(update["Folder/B.md"])
        } catch WorkspaceFileError.externalChange {
            // A changed spelling requires a fresh inventory on case-insensitive volumes.
            XCTAssertTrue(fixture.exists(newPath))
        }
    }

    func testDeletionRejectsAliasesAndNeverUsesADifferentVault() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let rows = try notes(["A.md"], in: fixture)
        let alias = Note(path: "a.md", source: rows[0].source, modified: .now)
        do {
            _ = try await PreparedListEdit(deletion(rows + [alias]), on: fixture.disk)
            XCTFail("Accepted the same path twice")
        } catch WorkspaceFileError.invalidPath {}
        let sample = try await PreparedListEdit(deletion(rows), on: fixture.disk)
        XCTAssertThrowsError(try sample.plan(in: fixture.home))
        let saved = try await fixture.operations.perform(sample)
        XCTAssertEqual(saved.deleted, ["A.md"])
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes("A.md"), Data(rows[0].source.utf8))
    }
}
