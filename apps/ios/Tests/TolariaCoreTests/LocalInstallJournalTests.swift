import XCTest
@testable import TolariaCore

final class LocalInstallJournalTests: XCTestCase {
    func testInterruptionBeforeAfterAndBetweenMovesLeavesNoUnlistedCopyOrGrant() async throws {
        for count in 0...2 {
            let item = try await InterruptedImport(self, moved: count)
            try await item.reopen()
            XCTAssertFalse(item.exists(item.cache))
            XCTAssertFalse(item.exists(item.grant))
            XCTAssertFalse(item.exists(item.stage.folder))
            try await item.reopen()
        }
    }

    func testPartialRollbackFinishesWithoutRecreatingTheCache() async throws {
        let item = try await InterruptedImport(self)
        let entry = try XCTUnwrap(item.stage.entries.last)
        try relocateWorkspaceEntry(item.cache, entry.staged)
        try await item.reopen()
        XCTAssertFalse(item.exists(item.cache))
        XCTAssertFalse(item.exists(item.grant))
    }

    func testStageRetainsAnUnexpectedDocumentAndCannotRetryAgainstNewEdits() async throws {
        let item = try await InterruptedImport(self)
        let extra = item.stage.folder.appending(path: "Extra.md")
        try Data("Only version".utf8).write(to: extra)
        try await item.reopen()
        XCTAssertEqual(try String(contentsOf: extra, encoding: .utf8), "Only version")
        XCTAssertFalse(item.exists(item.stage.folder.appending(path: "pending.json")))
        try await item.reopen()
        XCTAssertEqual(try String(contentsOf: extra, encoding: .utf8), "Only version")
    }

    func testAnEditFollowingThePrivateRenameSurvivesRetirement() async throws {
        let item = try await InterruptedImport(self)
        let entry = try XCTUnwrap(item.stage.entries.last)
        try relocateWorkspaceEntry(item.cache, entry.staged)
        let note = entry.staged.appending(path: "Trip.md")
        try Data("Edit during rollback".utf8).write(to: note)
        try await item.reopen()
        XCTAssertEqual(try String(contentsOf: note, encoding: .utf8), "Edit during rollback")
        XCTAssertFalse(item.exists(item.stage.folder.appending(path: "pending.json")))
    }

    func testCollisionAfterGrantMoveDoesNotAttachTheImportToAnUnrelatedFolder() async throws {
        let item = try await InterruptedImport(self, moved: 1)
        try FileManager.default.createDirectory(at: item.cache, withIntermediateDirectories: false)
        try Data("Unrelated".utf8).write(to: item.note)
        try await item.reopen()
        XCTAssertEqual(try String(contentsOf: item.note, encoding: .utf8), "Unrelated")
        XCTAssertFalse(item.exists(item.grant))
    }

    func testInterruptedEmptyVaultCreation() async throws {
        let item = try await InterruptedImport(self, linked: false)
        XCTAssertTrue(item.exists(item.cache))
        try await item.reopen()
        XCTAssertFalse(item.exists(item.cache))
    }

    func testCatalogPublicationWinsEvenIfTheStageStillExists() async throws {
        let item = try await InterruptedImport(self)
        try item.publish()
        try await item.reopen(active: item.record.id)
        try item.requireRetained()
        XCTAssertFalse(item.exists(item.stage.folder))
    }

    func testListingOnlyForgetCannotReactivateAnOldReceipt() async throws {
        let item = try await InterruptedImport(self)
        try item.publish()
        let current = try XCTUnwrap(item.config.read())
        let vault = try XCTUnwrap(current.library(home: item.base.home).active)
        _ = try await ManagedVaults(home: item.base.home).forget(vault)
        _ = try await item.base.store.select("getting-started")
        try await item.reopen()
        try item.requireRetained()
    }

    func testCorruptPrimaryWithReadableBackupCannotAuthorizeCleanup() async throws {
        let item = try await InterruptedImport(self)
        let primary = try item.config.location("git-vaults.json")
        let bytes = try Data(contentsOf: primary)
        try bytes.write(to: primary.appendingPathExtension("backup"))
        try Data("invalid".utf8).write(to: primary)
        try await item.reopen()
        try item.requireRetained()
        try bytes.write(to: primary)
        try await item.reopen()
        try item.requireRetained()
    }

    func testEditedCopyStaysProtectedEvenIfBytesAreLaterRestored() async throws {
        let item = try await InterruptedImport(self)
        let collision = item.stage.folder.appending(path: "retained.json")
        try Data("Existing".utf8).write(to: collision)
        try Data("New edit".utf8).write(to: item.note)
        try await item.reopen()
        try item.requireRetained("New edit")
        XCTAssertFalse(item.exists(item.stage.folder.appending(path: "pending.json")))
        XCTAssertEqual(try String(contentsOf: collision, encoding: .utf8), "Existing")
        try Data("Original".utf8).write(to: item.note)
        try await item.reopen()
        try item.requireRetained()
    }

    func testAReplacementBookmarkProtectsTheCopyAsWell() async throws {
        let item = try await InterruptedImport(self)
        let previous = try Data(contentsOf: item.grant)
        try previous.write(to: item.grant, options: .atomic)
        try await item.reopen()
        try item.requireRetained()
    }

    func testMalformedReceiptCannotObstructTheRestOfTheLibrary() async throws {
        let item = try await InterruptedImport(self)
        try Data("not a receipt".utf8).write(to: item.stage.folder.appending(path: "pending.json"))
        try await item.reopen()
        try item.requireRetained()
    }

    func testMatchingBytesAtAReplacementFolderDoNotAuthorizeRollback() async throws {
        let item = try await InterruptedImport(self)
        let other = item.base.home.appending(path: "Retained")
        try relocateWorkspaceEntry(item.cache, other)
        try FileManager.default.copyItem(at: other, to: item.cache)
        try await item.reopen()
        try item.requireRetained()
    }
}

private struct InterruptedImport {
    let base: VaultStorageFixture
    let record: VaultRecord
    let stage: LocalInstallJournal
    let cache: URL
    let grant: URL
    var config: VaultCatalogFile { VaultCatalogFile(home: base.home) }
    var note: URL { cache.appending(path: "Trip.md") }

    init(_ test: XCTestCase, moved: Int = 2, linked: Bool = true) async throws {
        base = try VaultStorageFixture(test)
        try base.seed()
        _ = try await base.store.start()
        let id = "local-" + UUID().uuidString.lowercased()
        record = VaultRecord(id: id, label: "Trip", directory: "Local Vaults/" + id)
        let vault = try record.resolve(home: base.home, git: false)
        cache = vault.root
        grant = try LocalBookmark(home: base.home, vault: vault).file
        try base.write("Original", to: "Provider/Trip.md")
        let installer = LocalVaultInstallation(config: VaultCatalogFile(home: base.home), vault: vault)
        stage = try installer.stage(from: linked ? base.home.appending(path: "Provider") : nil)
        for entry in stage.entries.prefix(moved) { try entry.install() }
    }

    func exists(_ item: URL) -> Bool { FileManager.default.fileExists(atPath: item.path) }

    func publish() throws {
        var catalog = try XCTUnwrap(config.read())
        catalog.appendLocal(record)
        try config.publish(catalog)
    }

    func requireRetained(_ value: String = "Original") throws {
        XCTAssertEqual(try String(contentsOf: note, encoding: .utf8), value)
        XCTAssertTrue(exists(grant))
    }

    func reopen(active: String = "getting-started") async throws {
        let library = try await base.store.start()
        XCTAssertEqual(library.active?.id, active)
        let note = base.home.appending(path: "Provider/Trip.md")
        XCTAssertEqual(try String(contentsOf: note, encoding: .utf8), "Original")
    }
}
