import XCTest
@testable import TolariaCore

final class VaultRemovalTests: XCTestCase {
    let remote = "https://github.com/tolaria-example/sample"

    func testOnlyTheSelectedGitCopyCanBeRemoved() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        let starter = try await fixture.store.start()
        let local = try XCTUnwrap(starter.active)
        let manager = ManagedVaults(home: fixture.home)
        let opened = try await manager.clone(remote) { _, root in
            try FileManager.default.createDirectory(at: root.appending(path: ".git"), withIntermediateDirectories: true)
        }
        let git = try XCTUnwrap(opened.library.active)
        await expectVaultError { _ = try await manager.removeCopy(local) }
        let forged = Vault(id: git.id, label: git.label, alias: git.alias, root: local.root,
                           repositoryURL: git.repositoryURL)
        await expectVaultError { _ = try await manager.removeCopy(forged) }
        let revised = try await manager.removeCopy(git)
        XCTAssertNil(revised.active)
        XCTAssertEqual(revised.vaults, [local])
        XCTAssertFalse(FileManager.default.fileExists(atPath: git.root.path))
        XCTAssertTrue(FileManager.default.fileExists(atPath: local.root.path))
        let persisted = try VaultCatalogFile(home: fixture.home).read()?.library(home: fixture.home)
        XCTAssertEqual(persisted?.vaults, [local])
        XCTAssertNil(persisted?.active)
    }

    func testSymlinkToAnUnrelatedCopyNeverGrantsRemovalPermission() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        let manager = ManagedVaults(home: fixture.home)
        let starter = try await fixture.store.start()
        let other = try XCTUnwrap(starter.active)
        let opened = try await manager.clone(remote) { _, root in
            try FileManager.default.createDirectory(at: root.appending(path: ".git"), withIntermediateDirectories: true)
        }
        let git = try XCTUnwrap(opened.library.active)
        try FileManager.default.removeItem(at: git.root)
        try FileManager.default.createSymbolicLink(at: git.root, withDestinationURL: other.root)
        await expectVaultError { _ = try await manager.removeCopy(git) }
        XCTAssertTrue(FileManager.default.fileExists(atPath: other.root.appending(path: "Notes/Home.md").path))
    }
}
