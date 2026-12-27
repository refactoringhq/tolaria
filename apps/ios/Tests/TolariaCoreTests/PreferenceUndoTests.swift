import XCTest
@testable import TolariaCore

final class PreferenceUndoTests: XCTestCase {
    private let original = "---\r\nPublished: \"true\" # Keep\r\n---\r\n# A\r\n"

    private func conversion(_ preferences: VaultListPreferences) throws -> VaultOperation {
        let note = Note(path: "A.md", source: original, modified: Date())
        return .revision(try .property(note, key: "published", to: "false", kind: .boolean, preferences: preferences))
    }

    func testInterruptedPropertyConversionAndUndoRecoverAsOneEntry() async throws {
        for step in 0...1 {
            let fixture = try OperationFixture()
            defer { try? fixture.close() }
            try fixture.save("A.md", original)
            let store = VaultListStore(home: fixture.home, root: fixture.root)
            let action = try conversion(store.read())
            let interrupted = VaultOperations(root: fixture.root, home: fixture.home) { current in
                if current == step { throw CocoaError(.fileWriteUnknown) }
            }
            let snapshot = try await fixture.disk.snapshot()
            await expectVaultError { try await interrupted.perform(action, expecting: snapshot) }
            let change = try await fixture.operations.recover()
            XCTAssertTrue(change.resumedAction)
            XCTAssertTrue(change.preferencesUpdated)
            XCTAssertEqual(change.changedPaths, ["A.md"])
            let updated = original.replacingOccurrences(of: "\"true\"", with: "false")
            XCTAssertEqual(try fixture.bytes("A.md"), Data(updated.utf8))
            XCTAssertEqual(try store.read().displayModes, ["Published": .boolean])
            await expectVaultError { try await interrupted.undo() }
            let restored = try await fixture.operations.recover()
            XCTAssertTrue(restored.resumedAction && restored.canRedo)
            XCTAssertFalse(restored.canUndo)
            XCTAssertNil(try store.read().bytes)
            XCTAssertEqual(try fixture.bytes("A.md"), Data(original.utf8))
            try await fixture.operations.redo()
            XCTAssertEqual(try fixture.bytes("A.md"), Data(updated.utf8))
            XCTAssertEqual(try store.read().displayModes, ["Published": .boolean])
        }
    }

    func testExternalReplacementAfterTextReceiptCancelsPendingOverride() async throws {
        try await checkSupersededConversion(moved: false)
    }

    func testExternalMoveAfterTextReceiptDoesNotPreventReopening() async throws {
        try await checkSupersededConversion(moved: true)
    }

    private func checkSupersededConversion(moved: Bool) async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", original)
        let store = VaultListStore(home: fixture.home, root: fixture.root)
        let action = try conversion(store.read())
        let interrupted = VaultOperations(root: fixture.root, home: fixture.home) { step in
            if step == 0 { throw CocoaError(.fileWriteUnknown) }
        }
        let snapshot = try await fixture.disk.snapshot()
        await expectVaultError { try await interrupted.perform(action, expecting: snapshot) }
        let converted = try fixture.bytes("A.md")
        XCTAssertNotEqual(converted, Data(original.utf8))
        if moved {
            try FileManager.default.moveItem(at: fixture.root.appending(path: "A.md"),
                                             to: fixture.root.appending(path: "Moved.md"))
        } else {
            try fixture.save("A.md", original)
        }
        let recovered = try await fixture.operations.recover()
        XCTAssertNil(recovered.completedSubmission)
        XCTAssertFalse(recovered.preferencesUpdated || recovered.canUndo)
        XCTAssertNil(try store.read().bytes)
        let settled = try await fixture.operations.recover()
        XCTAssertFalse(settled.resumedAction)
        if moved {
            XCTAssertFalse(fixture.exists("A.md"))
            XCTAssertEqual(try fixture.bytes("Moved.md"), converted)
            return
        }
        XCTAssertEqual(try fixture.bytes("A.md"), Data(original.utf8))
        try await fixture.run(action)
        XCTAssertEqual(try store.read().displayModes["Published"], .boolean)
    }

    func testEitherConflictStopsBothPartsBeforePublishing() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", original)
        let store = VaultListStore(home: fixture.home, root: fixture.root)
        let before = try store.read()
        let action = try conversion(before)
        let newer = try store.save(defaultNoteWidth: .wide, replacing: before)
        await expectVaultError { try await fixture.run(action) }
        XCTAssertEqual(try fixture.bytes("A.md"), Data(original.utf8))
        XCTAssertEqual(try store.read().bytes, newer.bytes)
        try await fixture.run(conversion(newer))
        let converted = try store.read()
        try fixture.save("A.md", "External edit")
        await expectVaultError { try await fixture.operations.undo() }
        XCTAssertEqual(try store.read().bytes, converted.bytes)
        XCTAssertEqual(try fixture.bytes("A.md"), Data("External edit".utf8))
        let result = try await fixture.operations.recover()
        XCTAssertFalse(result.resumedAction)
    }

    func testTitleAndDisplaySettingRestoreReferencesAndOriginalSettingsBytes() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let store = VaultListStore(home: fixture.home, root: fixture.root)
        let before = try store.save(PropertyDisplayEdit(key: "title", kind: .status), replacing: store.read())
        let note = Note(path: "old.md", source: "---\ntitle: Old\n---\n# A", modified: Date())
        try fixture.save(note.path, note.source)
        try fixture.save("Ref.md", "[[old|read]]")
        let request = try VaultRevisionRequest.property(note, key: "title", to: "New", kind: .text, preferences: before)
        let change = try await fixture.run(.revision(request))
        XCTAssertEqual(change.moved[note.path], "new.md")
        XCTAssertEqual(try fixture.bytes("Ref.md"), Data("[[new|read]]".utf8))
        XCTAssertNil(try store.read().displayModes["title"])
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        try await reopened.undo()
        XCTAssertEqual(try fixture.bytes("Ref.md"), Data("[[old|read]]".utf8))
        XCTAssertEqual(try fixture.bytes(note.path), Data(note.source.utf8))
        XCTAssertEqual(try store.read().bytes, before.bytes)
        try await reopened.redo()
        XCTAssertTrue(fixture.exists("new.md"))
        XCTAssertNil(try store.read().displayModes["title"])
    }

    func testUnknownModesArePreservedAndCannotBeReplacedByConversion() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", original)
        let store = VaultListStore(home: fixture.home, root: fixture.root)
        let config = fixture.home.appending(path: "Documents/.tolaria-mobile-config")
        try FileManager.default.createDirectory(at: config, withIntermediateDirectories: true)
        let future = #"{"kind":"stars","exact":1234567890123456789012345,"source":"\u0041"}"#
        let source = #"{"propertyDisplayModes":{"Published":\#(future)}}"#
        try Data(source.utf8).write(to: config.appending(path: VaultListStore.filename(fixture.root.absoluteString)))
        let before = try store.read()
        XCTAssertThrowsError(try conversion(before))
        XCTAssertEqual(try fixture.bytes("A.md"), Data(original.utf8))
        let note = Note(path: "A.md", source: original, modified: Date())
        let request = try VaultRevisionRequest.property(note, key: "score", to: "5", kind: .number, preferences: before)
        try await fixture.run(.revision(request))
        let saved = try store.read()
        XCTAssertTrue(try XCTUnwrap(saved.source).contains(future))
        XCTAssertEqual(saved.displayModes["score"], .number)
        try await fixture.operations.undo()
        XCTAssertEqual(try store.read().bytes, Data(source.utf8))
        XCTAssertEqual(try fixture.bytes("A.md"), Data(original.utf8))
    }

    func testMatchingNoteBytesOnlyJournalTheChangedPreference() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let note = Note(path: "A.md", source: "---\npublished: true\n---\n# A", modified: Date())
        try fixture.save(note.path, note.source)
        let store = VaultListStore(home: fixture.home, root: fixture.root)
        let request = try VaultRevisionRequest.property(note, key: "published", to: "true",
                                                        kind: .boolean, preferences: store.read())
        let result = try await fixture.run(.revision(request))
        XCTAssertTrue(result.changedPaths.isEmpty)
        XCTAssertEqual(try store.read().displayModes["published"], .boolean)
        try await fixture.operations.undo()
        XCTAssertNil(try store.read().bytes)
        XCTAssertEqual(try fixture.bytes(note.path), Data(note.source.utf8))
    }

    func testUnmarkedMixedRecordIsRejectedEvenOnReplay() throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", original)
        let settings = VaultListStore(home: fixture.home, root: fixture.root)
        let before = try settings.read()
        let store = try managedWorkspaceText(fixture.root.absoluteString, home: fixture.home)
        var plan = VaultOperationPlan()
        plan.preferences = try PreferenceRevision(before, before.applying(defaultNoteWidth: .wide))
        plan.edits = [VaultRevision(literal: VaultRevisionRequest(path: "A.md", before: original, after: "Changed"))]
        let executor = VaultPlanExecutor(store: store, record: fixture.home, plan: plan,
                                         undo: false, settings: settings)
        XCTAssertThrowsError(try executor.preflight())
        XCTAssertThrowsError(try executor.execute(step: 0, identifier: UUID()))
        XCTAssertThrowsError(try executor.completed())
        XCTAssertEqual(try fixture.bytes("A.md"), Data(original.utf8))
        XCTAssertNil(try settings.read().bytes)
    }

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
