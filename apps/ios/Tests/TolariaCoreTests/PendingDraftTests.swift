import XCTest
@testable import TolariaCore

final class PendingDraftTests: XCTestCase {
    let path = "Notes.md"

    func testPublishedReceiptReplaysOnceAfterTermination() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "Original")
        let write = DraftWrite(path: path, content: "Typed", expected: "Original")
        let history = try open(fixture)
        try history.stageDraft(write)
        try history.store.write(path, content: write.content, identifier: write.token.uuidString)
        let result = try await fixture.operations.recover()
        XCTAssertTrue(result.canUndo)
        XCTAssertEqual(result.changedPaths, [path])
        let repeated = try await fixture.operations.recover()
        XCTAssertTrue(repeated.changedPaths.isEmpty)
        let undo = try await fixture.operations.undo()
        XCTAssertFalse(undo.canUndo)
        XCTAssertEqual(try fixture.bytes(path), Data("Original".utf8))
    }

    func testTerminationBeforeWritingNeverPublishesIntentOverExternalFile() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "Original")
        let write = DraftWrite(path: path, content: "Typed", expected: "Original")
        try open(fixture).stageDraft(write)
        try fixture.save(path, "External")
        let result = try await fixture.operations.recover()
        XCTAssertFalse(result.canUndo)
        XCTAssertTrue(result.changedPaths.isEmpty)
        XCTAssertEqual(try fixture.bytes(path), Data("External".utf8))
        let snapshot = try await fixture.disk.snapshot()
        let copies = snapshot.files.filter { $0.path != path && $0.source == "Typed" }
        XCTAssertEqual(copies.count, 1)
        let copy = try XCTUnwrap(copies.first)
        let protection = try VaultUploadProtection(root: fixture.root, home: fixture.home)
        XCTAssertTrue(try protection.paths().contains(copy.path))
        _ = try await fixture.operations.recover()
        let second = try await fixture.disk.snapshot()
        XCTAssertEqual(second.files.count, 2)
    }

    private func open(_ fixture: OperationFixture) throws -> VaultOperationHistory {
        let store = try managedWorkspaceText(fixture.root.absoluteString, home: fixture.home)
        let directory = try VaultOperationHistory.location(root: fixture.root, home: fixture.home)
        let settings = VaultListStore(home: fixture.home, root: fixture.root)
        return try VaultOperationHistory(store: store, directory: directory, settings: settings, afterStep: { _ in })
    }

    func testUnavailableUndoRecordDoesNotPublishDestructiveSave() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "Keep these notes")
        let write = DraftWrite(path: path, content: "", expected: "Keep these notes")
        let parent = try VaultOperationHistory.location(root: fixture.root, home: fixture.home)
        let blocked = parent.appending(path: write.token.uuidString).appending(path: "plan.json")
        try FileManager.default.createDirectory(at: blocked, withIntermediateDirectories: true)
        await expectVaultError { _ = try await fixture.disk.save(write) }
        XCTAssertEqual(try fixture.bytes(path), Data(write.expected.utf8))
    }
}
