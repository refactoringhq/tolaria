import XCTest
@testable import TolariaCore

final class EditHistoryTests: XCTestCase {
    func testOpeningAnEmptyTimelineDoesNotCreateAJournal() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let folder = try VaultOperationHistory.location(root: vault.root, home: vault.home)
        let history = try await vault.operations.editHistory()
        XCTAssertTrue(history.undo.isEmpty)
        XCTAssertTrue(history.redo.isEmpty)
        XCTAssertFalse(FileManager.default.fileExists(atPath: folder.path))
    }

    func testLatestAndUndoneShowTheActualNextActionWithoutEditingTheStack() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try await vault.run(.createFolder(path: "First"))
        try await vault.run(.createFolder(path: "Second"))
        try await vault.run(.createFolder(path: "Third"))
        let before = try await vault.operations.editHistory()
        XCTAssertEqual(before.undo.map(\.summary.name), ["Third", "Second", "First"])
        XCTAssertTrue(before.undo.allSatisfy { $0.summary.kind == .created })
        try await vault.operations.applyHistory(XCTUnwrap(before.undo.first).target)
        try await vault.operations.undo()
        let after = try await vault.operations.editHistory()
        XCTAssertEqual(after.undo.map(\.id), [before.undo[2].id])
        XCTAssertEqual(after.redo.map(\.id), [before.undo[1].id, before.undo[0].id])
        XCTAssertFalse(vault.exists("Second"))
        try await vault.operations.applyHistory(XCTUnwrap(after.redo.first).target)
        XCTAssertTrue(vault.exists("Second"))
        XCTAssertFalse(vault.exists("Third"))
    }

    func testNewEditsAndNewVaultAtTheSamePathCannotConsumeAReviewedAction() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try await vault.run(.createFolder(path: "First"))
        let timeline = try await vault.operations.editHistory()
        let target = try XCTUnwrap(timeline.undo.first?.target)
        try await vault.run(.createFolder(path: "Next"))
        try await refuse(target, in: vault)
        XCTAssertTrue(vault.exists("Next"))
        try await vault.operations.undo()
        try FileManager.default.moveItem(at: vault.root, to: vault.home.appending(path: "Previous"))
        try vault.save("First/Safe.md", "Keep this")
        try await refuse(target, in: vault)
        XCTAssertEqual(try vault.bytes("First/Safe.md"), Data("Keep this".utf8))
    }

    func testRenameAndMoveSummariesFollowTheTransferInsteadOfBacklinks() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try vault.save("Draft.md", "Body")
        try vault.save("Reader.md", "Read [[Draft]]")
        try await vault.run(.createFolder(path: "Work"))
        try await vault.run(.move(from: "Draft.md", to: "Reviewed.md"))
        try await vault.run(.move(from: "Reviewed.md", to: "Work/Reviewed.md"))
        let timeline = try await vault.operations.editHistory()
        XCTAssertEqual(timeline.undo.map(\.summary.kind), [.moved, .renamed, .created])
        XCTAssertEqual(timeline.undo.first?.summary.name, "Work/Reviewed.md")
        XCTAssertEqual(timeline.undo[1].summary.name, "Draft.md → Reviewed.md")
    }

    func testMissingPlanCannotExposeAnOlderActionAsTheNextUndo() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try await vault.run(.createFolder(path: "First"))
        try await vault.run(.createFolder(path: "Second"))
        let before = try await vault.operations.editHistory()
        let id = try XCTUnwrap(before.undo.first?.id)
        let folder = try VaultOperationHistory.location(root: vault.root, home: vault.home)
        try FileManager.default.removeItem(at: folder.appending(path: id.uuidString + "/plan.json"))
        let history = try await vault.operations.editHistory()
        XCTAssertEqual(history.undo.first?.id, id)
        XCTAssertEqual(history.undo.first?.summary.kind, .unknown)
        XCTAssertEqual(history.undo.last?.summary.name, "First")
        XCTAssertTrue(vault.exists("Second"))
    }

    func testReadingOrActingOnAPendingJournalNeverResumesAnUnreviewedWrite() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try await vault.run(.createFolder(path: "First"))
        let timeline = try await vault.operations.editHistory()
        let target = try XCTUnwrap(timeline.undo.first?.target)
        let folder = try VaultOperationHistory.location(root: vault.root, home: vault.home)
        let index = folder.appending(path: "history.json")
        var state = try VaultHistoryState.read(from: index)
        state.pending = VaultPendingAction(record: timeline.undo[0].id, direction: .undo)
        let data = try JSONEncoder().encode(state)
        try data.write(to: index, options: .atomic)
        do {
            _ = try await vault.operations.editHistory()
            XCTFail("Displayed an unsettled history")
        } catch WorkspaceFileError.externalChange {}
        try await refuse(target, in: vault)
        XCTAssertEqual(try Data(contentsOf: index), data)
        XCTAssertTrue(vault.exists("First"))
    }

    func testReadingHistoryCannotFinalizeADraftOrPurge() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try await vault.run(.createFolder(path: "Keep"))
        let before = try await vault.operations.editHistory()
        let target = try XCTUnwrap(before.undo.first?.target)
        let folder = try VaultOperationHistory.location(root: vault.root, home: vault.home)
        let index = folder.appending(path: "history.json")
        let current = try VaultHistoryState.read(from: index)
        var draft = current
        draft.draft = UUID()
        var purge = current
        purge.purge = TrashPurge(items: [], records: [], retained: [])
        for state in [draft, purge] {
            let bytes = try JSONEncoder().encode(state)
            try bytes.write(to: index, options: .atomic)
            do {
                _ = try await vault.operations.editHistory()
                XCTFail("Accepted unsettled history")
            } catch WorkspaceFileError.externalChange {}
            try await refuse(target, in: vault)
            XCTAssertTrue(vault.exists("Keep"))
            XCTAssertEqual(try Data(contentsOf: index), bytes)
        }
    }

    func testTrashRestoreIsDistinctFromCreateAndReadingItLeavesNotesIntact() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try vault.save("Inbox.md", "# Draft")
        try await vault.run(.delete(path: "Inbox.md"))
        let trash = try await vault.operations.trashItems()
        try await vault.operations.restoreTrash(XCTUnwrap(trash.first), to: "Inbox.md")
        let timeline = try await vault.operations.editHistory()
        XCTAssertEqual(timeline.undo.map(\.summary.kind), [.restored, .deleted])
        XCTAssertEqual(timeline.undo.first?.summary.name, "Inbox.md")
        XCTAssertEqual(try vault.bytes("Inbox.md"), Data("# Draft".utf8))
    }

    func testLargePlanStillOccupiesItsPositionWithoutAFullDecode() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try await vault.run(.createFolder(path: "Large"))
        let before = try await vault.operations.editHistory()
        let folder = try VaultOperationHistory.location(root: vault.root, home: vault.home)
        let head = try XCTUnwrap(before.undo.first)
        let plan = folder.appending(path: head.id.uuidString + "/plan.json")
        var data = try Data(contentsOf: plan)
        data.append(Data(repeating: 32, count: 1024 * 1024))
        try data.write(to: plan)
        let timeline = try await vault.operations.editHistory()
        XCTAssertEqual(timeline.undo.first?.summary.kind, .unknown)
        XCTAssertEqual(timeline.undo.first?.id, head.id)
        XCTAssertTrue(vault.exists("Large"))
    }

    func testPurgingOneMemberInvalidatesAnOtherwiseIdenticalBulkUndo() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try vault.save("A.md", "First")
        try vault.save("B.md", "Second")
        try await vault.run(.bulk(paths: ["A.md", "B.md"], action: .delete))
        let timeline = try await vault.operations.editHistory()
        let target = try XCTUnwrap(timeline.undo.first?.target)
        let trash = try await vault.operations.trashItems()
        try await vault.operations.purgeTrash(XCTUnwrap(trash.first { $0.path == "A.md" }))
        try await refuse(target, in: vault)
        XCTAssertFalse(vault.exists("A.md"))
        XCTAssertFalse(vault.exists("B.md"))
        let updated = try await vault.operations.editHistory()
        XCTAssertEqual(timeline.undo.first?.id, updated.undo.first?.id)
        try await vault.operations.applyHistory(XCTUnwrap(updated.undo.first?.target))
        XCTAssertEqual(try vault.bytes("B.md"), Data("Second".utf8))
    }

    private func refuse(_ target: EditHistory.Target, in vault: OperationFixture) async throws {
        do {
            try await vault.operations.applyHistory(target)
            XCTFail("Accepted stale action")
        } catch WorkspaceFileError.externalChange {}
    }
}
