import XCTest
@testable import TolariaCore

final class FlagEditTests: XCTestCase {
    private enum Interruption: Error { case afterStep }
    private let note = Note(path: "Plan.md", source: "# Caf\u{e9}\r\nDetails\r\n", modified: .distantPast)

    func testOtherNotesMayChangeButAnIdenticalPathInAnotherVaultCannotBeUsed() throws {
        let edit = FlagEdit(vault: "desk", note: note, key: "_organized", enabled: true)
        let other = Note(path: "File.md", source: "# New", modified: .now)
        let library = Library(notes: [other, note])
        XCTAssertNotNil(try edit.operation(in: "desk", library: library))
        XCTAssertNil(try edit.operation(in: "other", library: library))
        XCTAssertNil(try edit.operation(in: nil, library: library))
        XCTAssertThrowsError(try edit.operation(in: "desk", library: library.removing(note)))
        let revised = note.revised(source: "# Cafe\u{301}\r\nDetails\r\n", modified: .now)
        XCTAssertThrowsError(try edit.operation(in: "desk", library: library.replacing(revised)))
    }

    func testInvalidFrontmatterShowsAPropertyErrorInsteadOfOfferingAWrite() throws {
        let broken = note.revised(source: "---\nmissing: end\n", modified: .now)
        let edit = FlagEdit(vault: "desk", note: broken, key: "_organized", enabled: true)
        XCTAssertThrowsError(try edit.operation(in: "desk", library: Library(notes: [broken]))) { error in
            guard case NotePropertyError.invalidHeader = error else {
                return XCTFail("Expected invalid metadata")
            }
        }
    }

    func testOnlySupportedRowActionsCanBeRetried() throws {
        let library = Library(notes: [note])
        for key in ["title", "_favorite_index", "_deleted", "delete"] {
            let edit = FlagEdit(vault: "desk", note: note, key: key, enabled: true)
            XCTAssertNil(try edit.operation(in: "desk", library: library))
        }
        let noChange = FlagEdit(vault: "desk", note: note, key: "_archived", enabled: false)
        XCTAssertNil(try noChange.operation(in: "desk", library: library))
    }

    func testRetryCanBeUndoneOnceAcrossAllThreeFlags() async throws {
        for key in ["_favorite", "_organized", "_archived"] {
            try await checkUndo(key, original: note, enabled: true)
            let flagged = note.revised(source: try note.setting(key, to: "true"), modified: .now)
            try await checkUndo(key, original: flagged, enabled: false)
        }
    }

    private func checkUndo(_ key: String, original: Note, enabled: Bool) async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(original.path, original.source)
        let edit = FlagEdit(vault: "desk", note: original, key: key, enabled: enabled)
        let library = Library(notes: [original])
        let action = try XCTUnwrap(edit.operation(in: "desk", library: library))
        let change = try await fixture.run(action)
        XCTAssertEqual(change.changedPaths, [original.path])
        let content = try XCTUnwrap(String(data: fixture.bytes(original.path), encoding: .utf8))
        let saved = original.revised(source: content, modified: .now)
        XCTAssertEqual(saved.body, original.body)
        XCTAssertEqual(saved.favorite, enabled && key == "_favorite")
        XCTAssertEqual(saved.organized, enabled && key == "_organized")
        XCTAssertEqual(saved.archived, enabled && key == "_archived")
        XCTAssertNil(try edit.operation(in: "desk", library: library.replacing(saved)))
        let result = try await fixture.operations.undo()
        XCTAssertFalse(result.canUndo)
        XCTAssertEqual(try fixture.bytes(original.path), Data(original.source.utf8))
    }

    func testQueuedToggleFollowsOnlyTheExactPrecedingLocalWrite() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(note.path, note.source)
        let first = FlagEdit(vault: "desk", note: note, key: "_favorite", enabled: true)
        let next = FlagEdit(vault: "desk", note: note, key: "_favorite", enabled: false)
        let library = Library(notes: [note])
        let action = try XCTUnwrap(first.operation(in: "desk", library: library))
        let receipt = try await fixture.run(action)
        let source = try XCTUnwrap(String(data: fixture.bytes(note.path), encoding: .utf8))
        let saved = note.revised(source: source, modified: .now)
        let actual = library.replacing(saved)
        let toggle = try XCTUnwrap(next.following(first, receipt: receipt, library: actual))
        let remove = try XCTUnwrap(toggle.operation(in: "desk", library: actual))
        let newer = saved.revised(source: source + "Later", modified: .now)
        XCTAssertNil(next.following(first, receipt: receipt, library: actual.replacing(newer)))
        let foreign = FlagEdit(vault: "other", note: note, key: "_favorite", enabled: true)
        XCTAssertNil(next.following(foreign, receipt: receipt, library: actual))
        let stale = FlagEdit(vault: "desk", note: newer, key: "_favorite", enabled: false)
        XCTAssertNil(stale.following(first, receipt: receipt, library: actual))
        _ = try await fixture.run(remove)
        let readback = try XCTUnwrap(String(data: fixture.bytes(note.path), encoding: .utf8))
        XCTAssertFalse(note.revised(source: readback, modified: .now).favorite)
        _ = try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(note.path), Data(source.utf8))
    }

    func testRecoveryFinishingAnInterruptedEditCannotSubmitItAgain() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(note.path, note.source)
        let crash = VaultOperations(root: fixture.root, home: fixture.home) { step in
            if step == 0 { throw Interruption.afterStep }
        }
        let edit = FlagEdit(vault: "desk", note: note, key: "_organized", enabled: true)
        let operation = try XCTUnwrap(edit.operation(in: "desk", library: Library(notes: [note])))
        do {
            try await crash.perform(operation, expecting: fixture.disk.snapshot())
            XCTFail("Expected an interruption")
        } catch Interruption.afterStep {}
        let recovered = try await fixture.operations.recover()
        XCTAssertTrue(recovered.needsRefresh)
        let source = try XCTUnwrap(String(data: fixture.bytes(note.path), encoding: .utf8))
        let saved = note.revised(source: source, modified: .now)
        XCTAssertTrue(saved.organized)
        XCTAssertNil(try edit.operation(in: "desk", library: Library(notes: [saved])))
        let loaded = Library(notes: [saved])
        let feedback = edit.feedback(after: recovered, library: loaded)
        XCTAssertEqual(feedback?.key, "mobile.workspace.action.organized")
        let updated = saved.revised(source: source + "New information", modified: .now)
        XCTAssertNil(edit.feedback(after: recovered, library: loaded.replacing(updated)))
        let undone = try await fixture.operations.undo()
        XCTAssertFalse(undone.canUndo)
        XCTAssertEqual(try fixture.bytes(note.path), Data(note.source.utf8))
    }
}
