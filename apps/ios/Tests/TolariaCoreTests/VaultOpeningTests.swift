import XCTest
@testable import TolariaCore

final class VaultOpeningTests: XCTestCase {
    func testOpeningBrokenFolderLeavesActiveFilesAndCatalogInAgreement() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        let store = fixture.store
        let first = try await store.start()
        let previous = try XCTUnwrap(first.active)
        let importing = try await store.create(name: "Pictures")
        let folder = try XCTUnwrap(importing.active)
        let malformed = folder.root.appendingPathComponent("invalid.md")
        try Data([0xff, 0x00, 0x80]).write(to: malformed)
        await expectVaultError {
            _ = try await VaultOpening.prepare(folder, replacing: previous, home: fixture.home)
        }
        let restored = try await store.start()
        XCTAssertEqual(restored.active, previous)
        XCTAssertEqual(restored.vaults.count, 2)
        XCTAssertEqual(try Data(contentsOf: malformed), Data([0xff, 0x00, 0x80]))
    }

    func testBrokenOlderSelectionCannotUndoNewerActivation() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        let store = fixture.store
        let first = try await store.start()
        let broken = try await store.create(name: "Broken")
        let folder = try XCTUnwrap(broken.active)
        let selected = try await store.create(name: "Newer")
        try Data([0xff]).write(to: folder.root.appendingPathComponent("bad.md"))
        await expectVaultError {
            _ = try await VaultOpening.prepare(folder, replacing: first.active, home: fixture.home)
        }
        let restored = try await store.start()
        XCTAssertEqual(restored.active, selected.active)
    }

    func testOpeningProducesSnapshotAfterRecovery() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        let catalog = try await fixture.store.start()
        let vault = try XCTUnwrap(catalog.active)
        let prepared = try await VaultOpening.prepare(vault, replacing: nil, home: fixture.home)
        XCTAssertFalse(prepared.linked)
        XCTAssertTrue(prepared.snapshot.files.contains { $0.path == "Notes/Home.md" })
        XCTAssertFalse(prepared.change.canUndo)
    }
}
