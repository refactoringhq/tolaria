import XCTest
@testable import TolariaCore

final class PreferenceUndoTests: XCTestCase {
    func testListCustomizationFollowsNotesInOneHistoryAcrossRelaunch() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "# A")
        try await fixture.run(.delete(path: "A.md"))
        let store = VaultListStore(home: fixture.home, root: fixture.root)
        let before = try store.read()
        let after = try before.applying(defaultNoteWidth: .wide)
        let result = try await fixture.operations.customize(from: before, to: after)
        XCTAssertTrue(result.preferencesUpdated)
        XCTAssertTrue(result.changedPaths.isEmpty)
        XCTAssertEqual(try store.read().defaultNoteWidth, .wide)
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        try await reopened.undo()
        XCTAssertEqual(try store.read().bytes, before.bytes)
        XCTAssertFalse(fixture.exists("A.md"))
        try await reopened.undo()
        XCTAssertTrue(fixture.exists("A.md"))
        try await reopened.redo()
        try await reopened.redo()
        XCTAssertEqual(try store.read().bytes, after.bytes)
    }

    func testNewerPreferencesNeverGetOverwrittenByUndo() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let store = VaultListStore(home: fixture.home, root: fixture.root)
        let before = try store.read()
        let after = try before.applying(PropertyDisplayEdit(key: "score", kind: .number))
        _ = try await fixture.operations.customize(from: before, to: after)
        let newer = try store.save(defaultNoteWidth: .wide, replacing: after)
        await expectVaultError { _ = try await fixture.operations.undo() }
        XCTAssertEqual(try store.read().bytes, newer.bytes)
    }

    func testReplayOfAlreadyAppliedListWriteDoesNotConsumeSecondStep() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let store = VaultListStore(home: fixture.home, root: fixture.root)
        let before = try store.read()
        var draft = before.draft(for: .all)
        draft.fields = ["status"]
        draft.files.images = true
        let after = try before.applying(draft)
        let interrupted = VaultOperations(root: fixture.root, home: fixture.home) { _ in
            throw CocoaError(.fileWriteUnknown)
        }
        await expectVaultError { _ = try await interrupted.customize(from: before, to: after) }
        XCTAssertEqual(try store.read().bytes, after.bytes)
        let result = try await fixture.operations.recover()
        XCTAssertTrue(result.preferencesUpdated)
        try await fixture.operations.undo()
        XCTAssertNil(try store.read().bytes)
    }
}
