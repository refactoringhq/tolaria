import XCTest
@testable import TolariaCore

final class PreparedFlagTests: XCTestCase {
    let note = Note(path: "Inbox/A.md", source: "# Caf\u{e9}\r\n", modified: .distantPast)

    func testAnUnreadableSiblingDoesNotPreventOrganizingUndoOrRedo() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(note.path, note.source)
        let unreadable = Data([0xff, 0xff, 0xff])
        try fixture.save("Other.md", unreadable)
        let change = try await organize(fixture)
        XCTAssertEqual(change.changedPaths, [note.path])
        XCTAssertNotNil(change.completedSubmission)
        let expected = Data(try note.setting("_organized", to: "true").utf8)
        XCTAssertEqual(try fixture.bytes(note.path), expected)
        let undo = try await fixture.operations.undo()
        let restored = try await XCTUnwrap(undo.localFlag).readback(on: fixture.disk)
        XCTAssertFalse(restored.organized)
        XCTAssertEqual(try fixture.bytes(note.path), Data(note.source.utf8))
        let redo = try await fixture.operations.redo()
        let organized = try await XCTUnwrap(redo.localFlag).readback(on: fixture.disk)
        XCTAssertTrue(organized.organized)
        XCTAssertEqual(try fixture.bytes(note.path), expected)
        XCTAssertEqual(try fixture.bytes("Other.md"), unreadable)
    }

    private func organize(_ fixture: OperationFixture) async throws -> VaultChange {
        let flag = FlagEdit(vault: "desk", note: note, key: "_organized", enabled: true)
        let prepared = try await PreparedFlag(flag, on: fixture.disk)
        let change = try await fixture.operations.perform(prepared)
        let saved = try await XCTUnwrap(change.localFlag).readback(on: fixture.disk)
        XCTAssertTrue(saved.organized)
        XCTAssertEqual(saved.path, note.path)
        return change
    }

    func testRecheckAtPublicationProtectsEvenCanonicallyEquivalentExternalEdits() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(note.path, note.source)
        let flag = FlagEdit(vault: "desk", note: note, key: "_archived", enabled: true)
        let prepared = try await PreparedFlag(flag, on: fixture.disk)
        let edited = Data("# Cafe\u{301}\r\n".utf8)
        try fixture.save(note.path, edited)
        do {
            try await fixture.operations.perform(prepared)
            XCTFail("Accepted different bytes")
        } catch WorkspaceFileError.externalChange {}
        XCTAssertEqual(try fixture.bytes(note.path), edited)
        let status = try await fixture.operations.recover()
        XCTAssertFalse(status.canUndo)
        XCTAssertNil(status.completedSubmission)
    }

    func testRetryAfterPublicationShowsTheReplacementAndRefusesToEditIt() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(note.path, note.source)
        let flag = FlagEdit(vault: "desk", note: note, key: "_organized", enabled: true)
        let prepared = try await PreparedFlag(flag, on: fixture.disk)
        let receipt = try await fixture.operations.perform(prepared)
        let accepted = try XCTUnwrap(receipt.completedSubmission)
        let read = try XCTUnwrap(receipt.localFlag)
        try fixture.save(note.path, "# New note")
        let current = try await read.readback(on: fixture.disk, checkingBytes: false)
        XCTAssertEqual(current.source, "# New note")
        let library = Library(notes: [current])
        XCTAssertThrowsError(try ListEdit.flag(flag).resolve(in: "desk", library: library,
                                                           accepted: accepted, after: receipt))
        XCTAssertEqual(try fixture.bytes(note.path), Data(current.source.utf8))
    }

    func testPackageDescendantsCannotBypassTheIndex() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let hidden = Note(path: "Hidden.app/A.md", source: note.source, modified: .now)
        try fixture.save(hidden.path, hidden.source)
        let flag = FlagEdit(vault: "desk", note: hidden, key: "_organized", enabled: true)
        do {
            _ = try await PreparedFlag(flag, on: fixture.disk)
            XCTFail("Accepted an unindexed package descendant")
        } catch WorkspaceFileError.invalidPath {}
    }

    func testDirectoryURLAndFileURLForTheSameRootShareAnIdentity() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(note.path, note.source)
        let url = URL(fileURLWithPath: fixture.root.path, isDirectory: false)
        let flag = FlagEdit(vault: "desk", note: note, key: "_organized", enabled: true)
        let prepared = try await PreparedFlag(flag, on: VaultDisk(root: url, home: fixture.home))
        let change = try await fixture.operations.perform(prepared)
        XCTAssertEqual(change.changedPaths, [note.path])
    }

    func testReadingAnAutomaticSelectionRejectsChangedAndMissingTargets() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let target = ListNoteReadback(note)
        try fixture.save(note.path, "different")
        do {
            _ = try await target.readback(on: fixture.disk)
            XCTFail("Opened a replacement")
        } catch WorkspaceFileError.externalChange {}
        try FileManager.default.removeItem(at: fixture.root.appending(path: note.path))
        let missing = try? await target.readback(on: fixture.disk)
        XCTAssertNil(missing)
    }

    func testFlagsCannotCrossRootsEvenWhenBothFilesMatch() async throws {
        let first = try OperationFixture()
        defer { try? first.close() }
        let second = try OperationFixture()
        defer { try? second.close() }
        for vault in [first, second] { try vault.save(note.path, note.source) }
        let flag = FlagEdit(vault: "desk", note: note, key: "_archived", enabled: true)
        let prepared = try await PreparedFlag(flag, on: first.disk)
        do {
            try await second.operations.perform(prepared)
            XCTFail("Accepted a different vault")
        } catch WorkspaceFileError.externalChange {}
        XCTAssertEqual(try second.bytes(note.path), Data(note.source.utf8))
    }

    func testPublishedArchiveSurvivesInterruptionAndUndo() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(note.path, note.source)
        let flag = FlagEdit(vault: "desk", note: note, key: "_archived", enabled: true)
        let prepared = try await PreparedFlag(flag, on: fixture.disk)
        let crash = VaultOperations(root: fixture.root, home: fixture.home) { _ in throw CocoaError(.fileWriteUnknown) }
        do {
            try await crash.perform(prepared)
            XCTFail("Missed interruption")
        } catch let pending as InterruptedSubmission {
            let change = try await fixture.operations.recover()
            XCTAssertEqual(change.completedSubmission, pending.record)
            let saved = try await XCTUnwrap(change.localFlag).readback(on: fixture.disk)
            XCTAssertTrue(saved.archived)
            try await fixture.operations.undo()
            XCTAssertEqual(try fixture.bytes(note.path), Data(note.source.utf8))
        }
    }

    func testFavoriteAndHiddenFileCannotBypassCatalog() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let hidden = Note(path: ".state/A.md", source: note.source, modified: .now)
        for flag in [FlagEdit(vault: "desk", note: hidden, key: "_organized", enabled: true),
                     FlagEdit(vault: "desk", note: note, key: "_favorite", enabled: true)] {
            try fixture.save(flag.note.path, flag.note.source)
            do {
                _ = try await PreparedFlag(flag, on: fixture.disk)
                XCTFail("Bypassed catalog")
            } catch WorkspaceFileError.invalidPath {}
        }
    }
}
