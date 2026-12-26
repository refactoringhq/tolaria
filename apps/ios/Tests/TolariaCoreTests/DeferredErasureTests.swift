import XCTest
@testable import TolariaCore

final class DeferredErasureTests: XCTestCase {
    func testCleanupFailureAfterCommitReturnsTheRevisedCatalogAndRetriesOnStartup() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        _ = try await fixture.store.start()
        let created = try await fixture.store.create(name: "Pending")
        let current = try XCTUnwrap(created.active)
        let manager = ManagedVaults(home: fixture.home)
        let approval = try await manager.reviewLocalCopy(current)
        let base = "Library/Application Support/"
        try fixture.write("Occupied", to: base + "TolariaRemovedCopies")
        let revised = try await manager.removeLocalCopy(approval)
        XCTAssertNil(revised.active)
        XCTAssertEqual(revised.vaults.map(\.id), ["getting-started"])
        let stage = fixture.home.appending(path: base + "TolariaRemovals/" + current.id)
        XCTAssertFalse(FileManager.default.fileExists(atPath: current.root.path))
        XCTAssertTrue(FileManager.default.fileExists(atPath: stage.appending(path: "checkout").path))
        let whileBlocked = try await fixture.store.start()
        XCTAssertEqual(whileBlocked.vaults, revised.vaults)
        XCTAssertNil(whileBlocked.active)
        XCTAssertTrue(FileManager.default.fileExists(atPath: stage.appending(path: "checkout").path))
        try FileManager.default.removeItem(at: fixture.home.appending(path: base + "TolariaRemovedCopies"))
        let reopened = try await fixture.store.start()
        XCTAssertEqual(reopened.vaults, revised.vaults)
        XCTAssertFalse(FileManager.default.fileExists(atPath: stage.path))
        let cleanup = CheckoutCleanup(config: VaultCatalogFile(home: fixture.home))
        XCTAssertEqual(try cleanup.pendingRemovals(), [current.id])
    }
}
