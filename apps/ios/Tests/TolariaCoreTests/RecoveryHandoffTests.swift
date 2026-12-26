import XCTest
@testable import TolariaCore

final class RecoveryHandoffTests: XCTestCase {
    private let empty = VaultChange(moved: [:], deleted: [], changedPaths: [], canUndo: false, canRedo: false)

    @MainActor
    func testInterruptedStartupPreservesSyncIndicatorUntilHistoryIsDurable() async throws {
        let fixture = try VaultStorageFixture(self)
        let vault = try await fixture.prepareRemote()
        try fixture.interruptSave(in: vault)
        _ = try await fixture.store.start()
        let next = fixture.store
        _ = try await next.start()
        let recovered = await next.recoveredPaths(for: vault)
        XCTAssertEqual(recovered.paths, ["Note.md"])
        XCTAssertEqual(try String(contentsOf: vault.root.appending(path: "Note.md"), encoding: .utf8), "Restored")
        let files = MobilePreferences(home: fixture.home)
        let history = SyncHistory(files: files)
        await history.restore()
        await history.recovered(empty, in: vault.id, replaying: recovered)
        let records = try await files.readHistory()
        XCTAssertTrue(records[vault.id]?.pending("Note.md") == true)
        let cleared = try await fixture.restart(vault)
        XCTAssertTrue(cleared.paths.isEmpty)
    }

    @MainActor
    func testNamesOutsideLegacySchemaStayPendingWithoutRenaming() async throws {
        let fixture = try VaultStorageFixture(self)
        let vault = try await fixture.prepareRemote()
        try fixture.interruptSave(in: vault, path: " Lead.md")
        _ = try await fixture.store.start()
        let recovered = try await fixture.restart(vault)
        XCTAssertEqual(recovered.paths, [" Lead.md"])
        let files = MobilePreferences(home: fixture.home)
        let history = SyncHistory(files: files)
        await history.restore()
        await history.recovered(empty, in: vault.id, replaying: recovered)
        let records = try await files.readHistory()
        XCTAssertEqual(records[vault.id]?.status, .pending)
        XCTAssertFalse(try XCTUnwrap(records[vault.id]).pending("Lead.md"))
    }

    @MainActor
    func testFailedHistoryWriteKeepsTheReceiptUntilRetrySucceeds() async throws {
        let fixture = try VaultStorageFixture(self)
        let vault = try await fixture.prepareRemote()
        try fixture.interruptSave(in: vault)
        let initial = try await fixture.restart(vault)
        let files = MobilePreferences(home: fixture.home)
        let history = SyncHistory(files: files)
        await history.restore()
        let obstruction = fixture.home.appending(path: "Documents/.tolaria-mobile-config/sync-history.json.backup")
        try FileManager.default.createDirectory(at: obstruction, withIntermediateDirectories: false)
        await history.recovered(empty, in: vault.id, replaying: initial)
        XCTAssertTrue(history.failed)
        let preserved = try await fixture.restart(vault)
        XCTAssertEqual(preserved.paths, ["Note.md"])
        try FileManager.default.removeItem(at: obstruction)
        await history.restore()
        XCTAssertTrue(history.available)
        let cleared = try await fixture.restart(vault)
        XCTAssertTrue(cleared.paths.isEmpty)
        let backup = try JSONDecoder().decode([String: SyncRecord].self, from: Data(contentsOf: obstruction))
        XCTAssertTrue(backup[vault.id]?.pending("Note.md") == true)
    }

    @MainActor
    func testDelayedAcknowledgementCannotClearAnotherRecovery() async throws {
        let fixture = try VaultStorageFixture(self)
        let vault = try await fixture.prepareRemote()
        try fixture.interruptSave(in: vault)
        let initial = try await fixture.restart(vault)
        try fixture.interruptSave(in: vault, path: "Later.md")
        let updated = try await fixture.restart(vault)
        XCTAssertEqual(updated.paths, ["Note.md", "Later.md"])
        let history = SyncHistory(files: MobilePreferences(home: fixture.home))
        await history.restore()
        await history.recovered(empty, in: vault.id, replaying: initial)
        let preserved = try await fixture.restart(vault)
        XCTAssertEqual(preserved.paths, ["Note.md", "Later.md"])
        await history.recovered(empty, in: vault.id, replaying: preserved)
        let cleared = try await fixture.restart(vault)
        XCTAssertTrue(cleared.paths.isEmpty)
    }
}

private extension VaultStorageFixture {
    func restart(_ vault: Vault) async throws -> SyncReplay.Delivery {
        let next = store
        _ = try await next.start()
        return await next.recoveredPaths(for: vault)
    }

    func prepareRemote() async throws -> Vault {
        try write("ref: refs/heads/main\n", to: "Documents/Git Vaults/desk/.git/HEAD")
        let repository = #"{"id":"desk","label":"Desk","repositoryUrl":"https://github.com/x/y"}"#
        try write(#"{"vaults":[\#(repository)],"activeId":"desk","localVaults":[]}"#, to: catalog)
        let library = try await store.start()
        return try XCTUnwrap(library.active)
    }

    func interruptSave(in vault: Vault, path: String = "Note.md") throws {
        var recovery = try managedWorkspaceText(vault.root.absoluteString, home: home)
        recovery.afterStage = { if $0 == .published { throw CocoaError(.fileWriteOutOfSpace) } }
        XCTAssertThrowsError(try recovery.write(path, content: "Restored"))
        XCTAssertTrue(FileManager.default.fileExists(atPath: recovery.journal.path))
    }
}
