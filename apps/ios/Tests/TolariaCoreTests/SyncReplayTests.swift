import XCTest
@testable import TolariaCore

final class SyncReplayTests: XCTestCase {
    @MainActor
    func testReplayedBatchAndFolderMoveJoinRecoveredChangesInTheirOwnVault() async throws {
        let fixture = try VaultStorageFixture(self)
        let store = try managedWorkspaceText(fixture.root.absoluteString, home: fixture.home)
        try stage(store, paths: ["Written.md", "Updated.md"])
        try stageEntry(store, change: WorkspaceEntryChange(path: "Old", toPath: "New", directory: true))
        var replay = SyncReplay()
        try replay.capture(store) { true }
        XCTAssertTrue(replay.consume(fixture.root.appending(path: "other")).paths.isEmpty)
        let paths = replay.consume(fixture.root)
        XCTAssertTrue(replay.consume(fixture.root).paths.isEmpty)
        let files = MobilePreferences(home: fixture.home)
        let history = SyncHistory(files: files)
        await history.restore()
        let change = VaultChange(moved: [:], deleted: [], changedPaths: ["Updated.md", "Extra.md"],
                                 canUndo: false, canRedo: false)
        await history.recovered(change, in: "desk", replaying: paths)
        let saved = try await files.readHistory()
        let record = try XCTUnwrap(saved["desk"])
        XCTAssertEqual(record.pendingRevision, 1)
        XCTAssertEqual(record.pendingPaths.map(\.path), ["Extra.md", "New", "Old", "Updated.md", "Written.md"])
        XCTAssertTrue(record.pending("New/Child.md"))
    }

    func testFailedOrAbsentReplayNeverMarksFilesAndACompletedDeleteIsRetained() throws {
        let fixture = try VaultStorageFixture(self)
        let store = try managedWorkspaceText(fixture.root.absoluteString, home: fixture.home)
        try stageEntry(store, change: WorkspaceEntryChange(path: "Deleted.md", toPath: nil, directory: false))
        var replay = SyncReplay()
        XCTAssertThrowsError(try replay.capture(store) { throw WorkspaceFileError.externalChange })
        XCTAssertTrue(replay.consume(fixture.root).paths.isEmpty)
        try replay.capture(store) { false }
        XCTAssertTrue(replay.consume(fixture.root).paths.isEmpty)
        try replay.capture(store) { true }
        try replay.capture(store) { false }
        XCTAssertEqual(replay.consume(fixture.root).paths, ["Deleted.md"])
    }

    func testLegacyTextMarkerWithoutReceiptStillRecordsTheNote() throws {
        let fixture = try VaultStorageFixture(self)
        let store = try managedWorkspaceText(fixture.root.absoluteString, home: fixture.home)
        let legacy = #"{"version":1,"path":"Legacy.md","content":"YWJj","identifier":null,"before":null}"#
        try write(Data(legacy.utf8), to: store.journal)
        var replay = SyncReplay()
        try replay.capture(store) { true }
        XCTAssertEqual(replay.consume(fixture.root).paths, ["Legacy.md"])
    }

    private func stage(_ store: WorkspaceTextRecovery, paths: [String]) throws {
        let entries = paths.map { PendingWorkspaceText(path: $0, before: nil, content: Data("Body".utf8)) }
        let record = WorkspaceTextRecord(identifier: UUID().uuidString, entries: entries)
        try write(JSONEncoder().encode(record), to: store.journal)
    }

    private func stageEntry(_ store: WorkspaceTextRecovery, change: WorkspaceEntryChange) throws {
        struct Journal: Encodable {
            let version = 1
            let change: WorkspaceEntryChange
            let before: WorkspaceEntryFingerprint
        }
        let before = WorkspaceEntryFingerprint(directory: change.directory, digest: textRecoveryDigest(Data()))
        let object = Journal(change: change, before: before)
        try write(JSONEncoder().encode(object), to: store.entryRecovery.journal)
    }

    private func write(_ data: Data, to file: URL) throws {
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: file)
    }
}
