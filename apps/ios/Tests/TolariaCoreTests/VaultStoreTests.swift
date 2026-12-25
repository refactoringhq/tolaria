import XCTest
@testable import TolariaCore

final class VaultStoreTests: XCTestCase {
    func testFreshStarterPublishesOfflineAndDoesNotReplaceEdits() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        let library = try await fixture.store.start()
        let initial = try XCTUnwrap(library.active)
        XCTAssertEqual(initial.id, "getting-started")
        let disk = VaultDisk(root: initial.root, home: fixture.home)
        let snapshot = try await disk.snapshot()
        XCTAssertEqual(snapshot.files.map(\.path), ["Media/icon.png", "Notes/Home.md"])
        XCTAssertNil(snapshot.files.first?.source)
        XCTAssertEqual(snapshot.files.last?.source, "# Welcome")
        try await disk.write("Notes/Home.md", source: "User edits", expecting: "# Welcome")
        try fixture.write("Bad manifest", to: "Bundle/manifest.json")
        let reopened = try await fixture.store.start()
        XCTAssertEqual(reopened.active, initial)
        let edited = try await disk.read("Notes/Home.md")
        XCTAssertEqual(edited, "User edits")
    }

    func testRejectsDamagedStarterAndResumesInstallationAfterRepair() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        try fixture.write("bad", to: "Bundle/images/pic.png")
        await expectVaultError { _ = try await fixture.store.start() }
        let catalog = fixture.home.appendingPathComponent(fixture.catalog)
        XCTAssertFalse(FileManager.default.fileExists(atPath: catalog.path))
        try fixture.seed()
        let library = try await fixture.store.start()
        XCTAssertEqual(library.active?.id, "getting-started")
    }

    func testEmptyCatalogAndIndependentNewVaultsKeepSelectionAcrossLaunches() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.write(#"{"vaults":[],"activeId":null,"localVaults":[]}"#, to: fixture.catalog)
        let empty = try await fixture.store.start()
        XCTAssertNil(empty.active)
        let first = try await fixture.store.create(name: "  Personal  ")
        let original = try XCTUnwrap(first.active)
        XCTAssertEqual(original.label, "Personal")
        let second = try await fixture.store.create(name: "Work")
        XCTAssertEqual(second.vaults.count, 2)
        XCTAssertNotEqual(second.active?.root, original.root)
        await expectVaultError { _ = try await fixture.store.create(name: " ") }
        await expectVaultError { _ = try await fixture.store.create(name: "../outside") }
        await expectVaultError { _ = try await fixture.store.select("missing") }
        _ = try await fixture.store.select(original.id)
        let restored = try await fixture.store.start()
        XCTAssertEqual(restored.active, original)
    }

    func testLegacyDirectoryIsRegisteredInPlace() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.write("Existing", to: "Documents/Tolaria Vault/Home.md")
        let reopened = try await fixture.store.start()
        XCTAssertEqual(reopened.active?.id, "local-legacy")
        XCTAssertEqual(reopened.active?.root.lastPathComponent, "Tolaria Vault")
    }

    func testBadCatalogRecoversBackupAndPreservesSavedGitAndSlug() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.write("invalid", to: fixture.catalog)
        try fixture.write("test", to: "Documents/Git Vaults/work/.git/HEAD")
        let catalog = """
        {"vaults":[{"id":"work","label":"Studio","repositoryUrl":"https://github.com/example/work.git",
        "alias":"daily-work"}],"activeId":"work","localVaults":[]}
        """
        try fixture.write(catalog, to: fixture.catalog + ".backup")
        let library = try await fixture.store.start()
        XCTAssertEqual(library.active?.alias, "daily-work")
        XCTAssertEqual(library.active?.repositoryURL?.lastPathComponent, "work.git")
        _ = try await fixture.store.create(name: "Another")
        let reopened = try await fixture.store.start()
        XCTAssertEqual(reopened.vaults.count, 2)
        let selected = try await fixture.store.select("work")
        XCTAssertEqual(library.active, selected.active)
    }

    func testOrphanedVaultOrInvalidCatalogCannotTriggerOnboarding() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        try fixture.write("Mine", to: "Documents/Local Vaults/desk/first.md")
        await expectVaultError { _ = try await fixture.store.start() }
        let unsafe = #"{"vaults":[],"localVaults":[{"id":"escape","label":"x","directory":"../Secrets"}]}"#
        try fixture.write(unsafe, to: fixture.catalog)
        await expectVaultError { _ = try await fixture.store.start() }
        let original = try await fixture.disk.read("first.md")
        XCTAssertEqual(original, "Mine")
    }

    func testLinkFilesFolderKeepsOriginalAndManagedCopySeparate() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        try fixture.write("From Files", to: "Provider/Planting.md")
        let source = fixture.home.appendingPathComponent("Provider")
        let library = try await fixture.store.linkFolder(url: source)
        let active = try XCTUnwrap(library.active)
        XCTAssertNotEqual(active.root, source)
        let disk = VaultDisk(root: active.root, home: fixture.home)
        let contents = try await disk.read("Planting.md")
        XCTAssertEqual(contents, "From Files")
        let session = try LinkedWorkspaceStore(home: fixture.home).session(active.root.absoluteString)
        XCTAssertTrue(session.isLinked)
    }
}
