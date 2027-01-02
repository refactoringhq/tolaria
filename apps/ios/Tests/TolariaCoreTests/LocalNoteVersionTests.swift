import XCTest
@testable import TolariaCore

final class LocalNoteVersionTests: XCTestCase {
    private let path = "Notes/June.md"
    private let original = "---\r\ntype: Note\r\n---\r\n# June 🪴\r\n"

    func testOrdinaryTypingSavePublishesOneVerifiedPreviousVersion() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, original)
        let write = DraftWrite(path: path, content: "Typed", expected: original)
        try await fixture.disk.save(write)
        let history = try await fixture.operations.localVersions(for: note("Typed"))
        XCTAssertEqual(history.versions.map(\.id), [write.token])
        XCTAssertEqual(history.versions.first?.source, original)
    }

    func testReadsOnlyThisNotesEarlierBytesAcrossRestartAndLeavesRedoIntact() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, original)
        let first = DraftWrite(path: path, content: "Middle", expected: original)
        try await fixture.disk.save(first)
        try fixture.save("Other.md", "Private")
        try await fixture.run(.revise(path: "Other.md", before: "Private", after: "Hidden"))
        let last = DraftWrite(path: path, content: "Latest", expected: "Middle")
        try await fixture.disk.save(last)
        try await fixture.disk.save(DraftWrite(path: "Other.md", content: "Future", expected: "Hidden"))
        try await fixture.operations.undo()

        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        let history = try await reopened.localVersions(for: note("Latest"))
        XCTAssertFalse(history.partial)
        let versions = history.versions
        XCTAssertEqual(versions.map(\.id), [last.token, first.token])
        XCTAssertEqual(versions.map { Data($0.source.utf8) }, [Data("Middle".utf8), Data(original.utf8)])
        XCTAssertEqual(try fixture.bytes(path), Data("Latest".utf8))
        try await reopened.redo()
        XCTAssertEqual(try fixture.bytes("Other.md"), Data("Future".utf8))
    }

    func testExternalDeletionAndRecreationWithIdenticalEmptyBytesCannotRevealPriorNote() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "Private")
        try await fixture.disk.save(DraftWrite(path: path, content: "", expected: "Private"))
        let current = try await fixture.operations.localVersions(for: note(""))
        XCTAssertEqual(current.versions.map(\.source), ["Private"])
        try FileManager.default.removeItem(at: fixture.root.appending(path: path))
        try fixture.save(path, "")
        let fresh = try await fixture.operations.localVersions(for: note(""))
        XCTAssertTrue(fresh.versions.isEmpty)
        XCTAssertTrue(fresh.partial)
        try await fixture.disk.save(DraftWrite(path: path, content: "Later", expected: ""))
        try await fixture.disk.save(DraftWrite(path: path, content: "Now", expected: "Later"))
        let saved = try await fixture.operations.localVersions(for: note("Now"))
        XCTAssertEqual(saved.versions.map(\.source), ["Later", ""])
        XCTAssertTrue(saved.partial)
    }

    func testUntrackedReplacementAfterWritingCannotAcquireAnotherNotesProof() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "Private")
        let file = fixture.root.appending(path: path)
        try await fixture.disk.save(DraftWrite(path: path, content: "Identical", expected: "Private")) { stage in
            if case .replaced = stage { try Data("Identical".utf8).write(to: file, options: .atomic) }
        }
        let history = try await fixture.operations.localVersions(for: note("Identical"))
        XCTAssertTrue(history.versions.isEmpty)
        XCTAssertTrue(history.partial)
        let replacement = try XCTUnwrap(LocalVersionIdentity(file))
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        await expectVaultError { try await reopened.undo() }
        XCTAssertEqual(LocalVersionIdentity(file), replacement)
        XCTAssertEqual(try fixture.bytes(path), Data("Identical".utf8))
        let settled = try await reopened.recover()
        XCTAssertFalse(settled.resumedAction)
    }

    func testInterruptedReplacementCannotUndoOverAnIdenticalFileAfterReopen() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try await interruptDraft(in: fixture)
        let file = fixture.root.appending(path: path)
        try Data("Identical".utf8).write(to: file, options: .atomic)
        let replacement = try XCTUnwrap(LocalVersionIdentity(file))
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        try await reopened.recover()
        await expectVaultError { try await reopened.undo() }
        XCTAssertEqual(LocalVersionIdentity(file), replacement)
        XCTAssertEqual(try fixture.bytes(path), Data("Identical".utf8))
        let settled = try await reopened.recover()
        XCTAssertFalse(settled.resumedAction)
    }

    func testInterruptedReplacementKeepsUndoForTheObservedFileOnly() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try await interruptDraft(in: fixture)
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        try await reopened.recover()
        let history = try await reopened.localVersions(for: note("Identical"))
        XCTAssertTrue(history.versions.isEmpty)
        try await reopened.undo()
        XCTAssertEqual(try fixture.bytes(path), Data("Private".utf8))
    }

    func testUnobservedReplayOfANewDraftCannotFallBackToContentOnlyUndo() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try await interruptDraft(in: fixture, afterReplacement: false)
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        try await reopened.recover()
        await expectVaultError { try await reopened.undo() }
        XCTAssertEqual(try fixture.bytes(path), Data("Identical".utf8))
    }

    private func interruptDraft(in fixture: OperationFixture, afterReplacement: Bool = true) async throws {
        struct Interrupted: Error {}
        try fixture.save(path, "Private")
        let write = DraftWrite(path: path, content: "Identical", expected: "Private")
        do {
            try await fixture.disk.save(write) { stage in
                if stage == (afterReplacement ? .replaced : .published) { throw Interrupted() }
            }
            XCTFail("Expected an interrupted save")
        } catch is Interrupted {}
    }

    func testFavoriteAfterTypingPreservesUndoAndRedoWithoutAddingAPreviewVersion() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, original)
        let typed = note("# Edited")
        try await fixture.disk.save(DraftWrite(path: path, content: typed.source, expected: original))
        let flag = FlagEdit(vault: "desk", note: typed, key: "_favorite", enabled: true)
        let request = try await PreparedFlag(favorite: flag, indexed: Library(notes: [typed]), on: fixture.disk)
        let change = try await fixture.operations.perform(request)
        let favorite = try await XCTUnwrap(change.localFlag).readback(on: fixture.disk)
        XCTAssertTrue(favorite.favorite)
        let history = try await fixture.operations.localVersions(for: favorite)
        XCTAssertTrue(history.versions.isEmpty)
        XCTAssertTrue(history.partial)
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(path), Data(typed.source.utf8))
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        try await reopened.undo()
        XCTAssertEqual(try fixture.bytes(path), Data(original.utf8))
        try await reopened.redo()
        try await reopened.redo()
        XCTAssertEqual(try fixture.bytes(path), Data(favorite.source.utf8))
    }

    func testOrdinaryRevisionAfterTypingCarriesUndoOnlyEvidence() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, original)
        try await fixture.disk.save(DraftWrite(path: path, content: "Typed", expected: original))
        try await fixture.run(.revise(path: path, before: "Typed", after: "Edited"))
        let history = try await fixture.operations.localVersions(for: note("Edited"))
        XCTAssertTrue(history.versions.isEmpty)
        XCTAssertTrue(history.partial)
        try await fixture.operations.undo()
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(path), Data(original.utf8))
    }

    func testUndoAndSubsequentNoOpNeverCreateFreshEvidenceForAnEarlierSave() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, original)
        try await fixture.disk.save(DraftWrite(path: path, content: "Second", expected: original))
        try await fixture.disk.save(DraftWrite(path: path, content: "Third", expected: "Second"))
        try await fixture.operations.undo()
        let undone = try await fixture.operations.localVersions(for: note("Second"))
        XCTAssertTrue(undone.versions.isEmpty)
        XCTAssertTrue(undone.partial)
        try await fixture.disk.save(DraftWrite(path: path, content: "Second", expected: "Second"))
        let noop = try await fixture.operations.localVersions(for: note("Second"))
        XCTAssertTrue(noop.versions.isEmpty)
        XCTAssertTrue(noop.partial)
    }

    func testNoJournalsAreCreatedForAnUntouchedNote() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, original)
        let history = try await fixture.operations.localVersions(for: note(original))
        XCTAssertTrue(history.versions.isEmpty)
        XCTAssertFalse(history.partial)
        XCTAssertFalse(FileManager.default.fileExists(atPath: fixture.home.appending(path: "Library").path))
    }

    func testStopsAtDeletedAndReusedPathEvenWhenReplacementHasIdenticalBytes() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "Private")
        try await fixture.run(.revise(path: path, before: "Private", after: original))
        try await fixture.run(.delete(path: path))
        try fixture.save(path, original)
        try await fixture.disk.save(DraftWrite(path: path, content: "New", expected: original))
        let history = try await fixture.operations.localVersions(for: note("New"))
        XCTAssertEqual(history.versions.map(\.source), [original])
        XCTAssertTrue(history.partial)
    }

    func testStopsAtFolderMoveAndRejectsChangedDiskContents() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "Private")
        try await fixture.run(.revise(path: path, before: "Private", after: original))
        try await fixture.run(.move(from: "Notes", destination: "Past"))
        try fixture.save(path, original)
        let history = try await fixture.operations.localVersions(for: note(original))
        XCTAssertTrue(history.versions.isEmpty)
        XCTAssertTrue(history.partial)
        try fixture.save(path, "External")
        await expectVaultError { _ = try await fixture.operations.localVersions(for: note(original)) }
    }

    func testDoesNotReplayAnInterruptedDraftOrTouchItsJournal() async throws {
        struct Interrupted: Error {}
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, original)
        let change = DraftWrite(path: path, content: "Pending", expected: original)
        await expectVaultError {
            try await fixture.disk.save(change) { if case .published = $0 { throw Interrupted() } }
        }
        let store = try managedWorkspaceText(fixture.root.absoluteString, home: fixture.home)
        let journal = try Data(contentsOf: store.journal)
        await expectVaultError { _ = try await fixture.operations.localVersions(for: note(original)) }
        XCTAssertEqual(try Data(contentsOf: store.journal), journal)
        XCTAssertEqual(try fixture.bytes(path), Data(original.utf8))
    }

    func testBlockedOperationRequiresExplicitRecoveryAndLeavesIndexAlone() async throws {
        struct Interrupted: Error {}
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, original)
        let interrupted = VaultOperations(root: fixture.root, home: fixture.home) { _ in throw Interrupted() }
        let snapshot = try await fixture.disk.snapshot()
        let action = VaultOperation.revise(path: path, before: original, after: "Edited")
        await expectVaultError { try await interrupted.perform(action, expecting: snapshot) }
        let directory = try VaultOperationHistory.location(root: fixture.root, home: fixture.home)
        let index = directory.appending(path: "history.json")
        let pending = try Data(contentsOf: index)
        XCTAssertEqual(try fixture.bytes(path), Data("Edited".utf8))
        await expectVaultError { _ = try await fixture.operations.localVersions(for: note("Edited")) }
        XCTAssertEqual(try Data(contentsOf: index), pending)
    }

    func testSkipsActiveTransferAndRejectsSymlinkInsteadOfReadingItsTarget() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, original)
        let session = UUID()
        try await fixture.disk.deferWrite(path: path, original: original, text: "Pending", session: session)
        await expectVaultError { _ = try await fixture.operations.localVersions(for: note(original)) }
        try await fixture.disk.clearDeferred(session: session)
        let alias = "Alias.md"
        try FileManager.default.createSymbolicLink(at: fixture.root.appending(path: alias),
                                                   withDestinationURL: fixture.root.appending(path: path))
        let linked = Note(path: alias, source: original, modified: .distantPast)
        await expectVaultError { _ = try await fixture.operations.localVersions(for: linked) }
    }

    private func note(_ text: String) -> Note {
        Note(path: path, source: text, modified: .distantPast)
    }
}

extension LocalNoteVersionTests {
    func testBatchUndoPreservesAnEarlierDraftAndRedoKeepsBothMembers() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, original)
        try fixture.save("Other.md", "Other")
        try await fixture.disk.save(DraftWrite(path: path, content: "Typed", expected: original))
        try await fixture.run(.bulk(paths: [path, "Other.md"], action: .archive))
        let archived = try fixture.bytes(path)
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes("Other.md"), Data("Other".utf8))
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(path), Data(original.utf8))
        try await fixture.operations.redo()
        try await fixture.operations.redo()
        XCTAssertEqual(try fixture.bytes(path), archived)
    }

    func testUnrelatedHundredFileBatchCannotEvictTheNextVerifiedDraftUndo() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, original)
        try await fixture.disk.save(DraftWrite(path: path, content: "Typed", expected: original))
        let others = (1...100).map { "Other/Note \($0).md" }
        for other in others { try fixture.save(other, "Other") }
        try await fixture.run(.bulk(paths: others, action: .archive))
        try await fixture.disk.save(DraftWrite(path: path, content: "Latest", expected: "Typed"))
        try await fixture.operations.undo()
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(path), Data("Typed".utf8))
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(path), Data(original.utf8))
    }

    func testBatchUndoCannotBridgeAcrossAByteIdenticalExternalReplacement() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "Private")
        try fixture.save("Other.md", "Other")
        try await fixture.disk.save(DraftWrite(path: path, content: "Typed", expected: "Private"))
        try await fixture.run(.bulk(paths: [path, "Other.md"], action: .archive))
        try fixture.bytes(path).write(to: fixture.root.appending(path: path), options: .atomic)
        try await fixture.operations.undo()
        await expectVaultError { try await fixture.operations.undo() }
        XCTAssertEqual(try fixture.bytes(path), Data("Typed".utf8))
    }
}
