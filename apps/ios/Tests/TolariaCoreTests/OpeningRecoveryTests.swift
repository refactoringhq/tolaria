import XCTest
@testable import TolariaCore

final class OpeningRecoveryTests: XCTestCase {
    func testInterruptedTransferRecoverySurvivesASecondLaunch() async throws {
        let fixture = try VaultStorageFixture(self)
        let vault = try await remote(fixture)
        let disk = VaultDisk(root: vault.root, home: fixture.home)
        try await disk.deferWrite(path: "Plan.md", original: "Initial", text: "While syncing", session: UUID())
        let prepared = try await VaultOpening.read(vault, home: fixture.home)
        XCTAssertEqual(prepared.change.changedPaths, ["Plan.md"])
        try await relaunch(fixture, vault, expecting: ["Plan.md"])
        XCTAssertEqual(try read(vault, "Plan.md"), "While syncing")
    }

    func testInterruptedMoveKeepsBothPathsUntilHistoryIsWritten() async throws {
        let fixture = try VaultStorageFixture(self)
        let vault = try await remote(fixture)
        let disk = VaultDisk(root: vault.root, home: fixture.home)
        let snapshot = try await disk.snapshot()
        let operations = VaultOperations(root: vault.root, home: fixture.home) { _ in
            throw CocoaError(.fileWriteOutOfSpace)
        }
        let move = VaultOperation.move(from: "Plan.md", to: "Route.md")
        do {
            try await operations.perform(move, expecting: snapshot)
            XCTFail("Did not suspend the move")
        } catch CocoaError.fileWriteOutOfSpace {}
        let prepared = try await VaultOpening.read(vault, home: fixture.home)
        XCTAssertEqual(prepared.change.moved["Plan.md"], "Route.md")
        try await relaunch(fixture, vault, expecting: ["Plan.md", "Route.md"])
        XCTAssertEqual(try read(vault, "Route.md"), "Initial")
    }

    func testUnconfirmedDraftProtectsOnlyTheRescuedCopyAndPreservesExternalBytes() async throws {
        let fixture = try VaultStorageFixture(self)
        let vault = try await remote(fixture)
        let store = try managedWorkspaceText(vault.root.absoluteString, home: fixture.home)
        let directory = try VaultOperationHistory.location(root: vault.root, home: fixture.home)
        let settings = VaultListStore(home: fixture.home, root: vault.root)
        let history = try VaultOperationHistory(store: store, directory: directory, settings: settings) { _ in }
        let write = DraftWrite(path: "Plan.md", content: "Typed", expected: "Initial")
        try history.stageDraft(write)
        try fixture.write("External", to: "Documents/Git Vaults/desk/Plan.md")
        _ = try await VaultOpening.read(vault, home: fixture.home)
        let name = "recovered-" + write.token.uuidString.lowercased() + ".md"
        try await relaunch(fixture, vault, expecting: [name])
        XCTAssertEqual(try read(vault, "Plan.md"), "External")
        XCTAssertEqual(try read(vault, name), "Typed")
        XCTAssertEqual(try VaultUploadProtection(directory: directory).paths(), [name])
    }

    func testNormalLaunchCanAcknowledgeADeferredEditImmediately() async throws {
        let fixture = try VaultStorageFixture(self)
        let vault = try await remote(fixture)
        let disk = VaultDisk(root: vault.root, home: fixture.home)
        try await disk.deferWrite(path: "Plan.md", original: "Initial", text: "New", session: UUID())
        try await relaunch(fixture, vault, expecting: ["Plan.md"])
    }

    @MainActor
    private func relaunch(_ fixture: VaultStorageFixture, _ vault: Vault, expecting paths: Set<String>) async throws {
        let next = fixture.store
        _ = try await next.start()
        let prepared = try await VaultOpening.read(vault, home: fixture.home)
        let replayed = await next.recoveredPaths(for: vault)
        let files = MobilePreferences(home: fixture.home)
        let history = SyncHistory(files: files)
        await history.restore()
        await history.recovered(prepared.change, in: vault.id, replaying: replayed)
        let saved = try await files.readHistory()
        XCTAssertEqual(Set(saved[vault.id]?.pendingPaths.map(\.path) ?? []), paths)
        let last = fixture.store
        _ = try await last.start()
        let cleared = await last.recoveredPaths(for: vault)
        XCTAssertTrue(cleared.paths.isEmpty)
    }

    private func read(_ vault: Vault, _ path: String) throws -> String {
        try String(contentsOf: vault.root.appending(path: path), encoding: .utf8)
    }

    private func remote(_ fixture: VaultStorageFixture) async throws -> Vault {
        try fixture.write("ref: refs/heads/main\n", to: "Documents/Git Vaults/desk/.git/HEAD")
        try fixture.write("Initial", to: "Documents/Git Vaults/desk/Plan.md")
        let repository = #"{"id":"desk","label":"Desk","repositoryUrl":"https://github.com/x/y"}"#
        try fixture.write(#"{"vaults":[\#(repository)],"activeId":"desk","localVaults":[]}"#, to: fixture.catalog)
        let library = try await fixture.store.start()
        return try XCTUnwrap(library.active)
    }
}
