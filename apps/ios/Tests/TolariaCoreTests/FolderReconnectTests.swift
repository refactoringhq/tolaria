import XCTest
@testable import TolariaCore

final class FolderReconnectTests: XCTestCase {
    func testReauthorizingTheSameFolderPreservesBothSidesAndPendingResolution() async throws {
        let link = try await prepared()
        let ticket = try await link.store.prepareReconnect(link.vault)
        let draft = link.vault.root.appending(path: "Plan.md")
        let remote = link.folder.appending(path: "Plan.md")
        let pending = link.grant.appendingPathExtension("resolution.json")
        try Data("Offline edit".utf8).write(to: draft)
        try Data("Provider edit".utf8).write(to: remote)
        try Data("Pending resolution".utf8).write(to: pending)
        let original = try link.state()
        try await link.store.reconnectFolder(ticket, choosing: link.folder)
        let saved = try link.state()
        XCTAssertEqual(saved.identity, original.identity)
        XCTAssertEqual(saved.baseline, original.baseline)
        XCTAssertEqual(try Data(contentsOf: pending), Data("Pending resolution".utf8))
        XCTAssertEqual(try Data(contentsOf: draft), Data("Offline edit".utf8))
        XCTAssertEqual(try Data(contentsOf: remote), Data("Provider edit".utf8))
        let library = try await link.store.start()
        XCTAssertEqual(library.active, link.vault)
        XCTAssertEqual(library.vaults.count, 2)
    }

    func testMovedProviderCanRenewItsOriginalBookmark() async throws {
        let link = try await prepared()
        let ticket = try await link.store.prepareReconnect(link.vault)
        let moved = link.fixture.home.appending(path: "Moved")
        try FileManager.default.moveItem(at: link.folder, to: moved)
        try await link.store.reconnectFolder(ticket, choosing: moved)
        let current = try LocalBookmark(home: link.fixture.home, vault: link.vault)
        guard case .current = try current.match(moved) else { return XCTFail("Stale bookmark") }
    }

    func testSameNameSameContentsAndReusedLocationCannotRedirectTheLink() async throws {
        let link = try await prepared()
        let ticket = try await link.store.prepareReconnect(link.vault)
        let original = try Data(contentsOf: link.grant)
        let catalog = link.fixture.home.appending(path: link.fixture.catalog)
        let prior = try Data(contentsOf: catalog)
        try link.fixture.write("Original", to: "Another/Personal/Plan.md")
        try await link.expectMismatch(ticket, choosing: link.fixture.home.appending(path: "Another/Personal"))
        try FileManager.default.moveItem(at: link.folder, to: link.fixture.home.appending(path: "Original"))
        try link.fixture.write("Original", to: "Personal/Plan.md")
        try await link.expectMismatch(ticket, choosing: link.folder)
        XCTAssertEqual(try Data(contentsOf: link.grant), original)
        XCTAssertEqual(try Data(contentsOf: catalog), prior)
    }

    func testCandidateIsBoundToCurrentWorkingCopyAndGrant() async throws {
        let link = try await prepared()
        let ticket = try await link.store.prepareReconnect(link.vault)
        let original = try Data(contentsOf: link.grant)
        try original.write(to: link.grant, options: .atomic)
        await expectVaultError { try await link.store.reconnectFolder(ticket, choosing: link.folder) }
        let fresh = try await link.store.prepareReconnect(link.vault)
        _ = try await link.store.select("getting-started")
        await expectVaultError { try await link.store.reconnectFolder(fresh, choosing: link.folder) }
        _ = try await link.store.select(link.vault.id)
        let replaced = link.fixture.home.appending(path: "Held")
        try FileManager.default.moveItem(at: link.vault.root, to: replaced)
        try FileManager.default.copyItem(at: replaced, to: link.vault.root)
        await expectVaultError { try await link.store.reconnectFolder(fresh, choosing: link.folder) }
        XCTAssertEqual(try Data(contentsOf: link.grant), original)
    }

    func testReauthorizationRequiresLiveCatalogEvenWhenBackupStillSelectsVault() async throws {
        let link = try await prepared()
        let ticket = try await link.store.prepareReconnect(link.vault)
        let catalog = link.fixture.home.appending(path: link.fixture.catalog)
        let prior = try Data(contentsOf: link.grant)
        try Data(contentsOf: catalog).write(to: catalog.appendingPathExtension("backup"))
        try Data("damaged".utf8).write(to: catalog)
        await expectVaultError { try await link.store.reconnectFolder(ticket, choosing: link.folder) }
        XCTAssertEqual(try Data(contentsOf: link.grant), prior)
    }

    func testDamagedOrUnverifiableGrantIsNotOverwritten() async throws {
        let link = try await prepared()
        var state = try link.state()
        state.identity = nil
        for data in [try JSONEncoder().encode(state), Data("damaged".utf8)] {
            try data.write(to: link.grant, options: .atomic)
            await expectVaultError { _ = try await link.store.prepareReconnect(link.vault) }
            XCTAssertEqual(try Data(contentsOf: link.grant), data)
        }
    }

    func testCancellationAndSymbolicLinksLeaveTheOriginalGrantAlone() async throws {
        let link = try await prepared()
        let ticket = try await link.store.prepareReconnect(link.vault)
        let before = try Data(contentsOf: link.grant)
        let alias = link.fixture.home.appending(path: "Alias")
        try FileManager.default.createSymbolicLink(at: alias, withDestinationURL: link.folder)
        await expectVaultError { try await link.store.reconnectFolder(ticket, choosing: alias) }
        let operation = Task {
            withUnsafeCurrentTask { $0?.cancel() }
            try await link.store.reconnectFolder(ticket, choosing: link.folder)
        }
        do {
            try await operation.value
            XCTFail("Accepted cancelled selection")
        } catch is CancellationError {}
        XCTAssertEqual(try Data(contentsOf: link.grant), before)
    }

    private func prepared() async throws -> ReconnectFixture {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        let store = fixture.store
        _ = try await store.start()
        try fixture.write("Original", to: "Personal/Plan.md")
        let folder = fixture.home.appending(path: "Personal")
        let library = try await store.linkFolder(url: folder)
        let vault = try XCTUnwrap(library.active)
        let grant = try LocalBookmark(home: fixture.home, vault: vault).file
        return ReconnectFixture(fixture: fixture, store: store, folder: folder, vault: vault, grant: grant)
    }
}

private struct ReconnectFixture {
    let fixture: VaultStorageFixture
    let store: VaultStore
    let folder: URL
    let vault: Vault
    let grant: URL

    func state() throws -> LinkedWorkspaceState {
        try JSONDecoder().decode(LinkedWorkspaceState.self, from: Data(contentsOf: grant))
    }

    func expectMismatch(_ ticket: FolderReconnect, choosing selected: URL) async throws {
        do {
            try await store.reconnectFolder(ticket, choosing: selected)
            XCTFail("Adopted a different folder")
        } catch FolderReconnect.Failure.differentFolder {}
    }
}
