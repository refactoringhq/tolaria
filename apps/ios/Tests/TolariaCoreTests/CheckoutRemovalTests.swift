import XCTest
@testable import TolariaCore

final class CheckoutRemovalTests: XCTestCase {
    func testBackupCannotAuthorizeDeletionWhenPrimaryIsCorrupt() async throws {
        let copy = try await DownloadedVault(self)
        try await copy.makeHistory()
        let config = VaultCatalogFile(home: copy.home)
        try config.publish(XCTUnwrap(config.read()))
        let note = copy.vault.root.appending(path: "Unpublished.md")
        try copy.write("Only on this device", to: note)
        try copy.fixture.write("broken", to: copy.fixture.catalog)

        await copy.expectRefusal()

        XCTAssertEqual(try Data(contentsOf: note), Data("Only on this device".utf8))
        XCTAssertEqual(try Data(contentsOf: config.location("git-vaults.json")), Data("broken".utf8))
        XCTAssertTrue(copy.exists(copy.history))
        XCTAssertNotNil(copy.cache.read(copy.vault))
        XCTAssertFalse(copy.exists(copy.receipt))
    }

    func testPendingCatalogAloneCannotAuthorizeDeletion() async throws {
        let copy = try await DownloadedVault(self)
        let config = VaultCatalogFile(home: copy.home)
        let primary = try config.location("git-vaults.json")
        let pending = try config.location("git-vaults.json.pending")
        let bytes = try Data(contentsOf: primary)
        try FileManager.default.moveItem(at: primary, to: pending)
        try FileManager.default.removeItem(at: config.location("git-vaults.json.backup"))

        await copy.expectRefusal()

        XCTAssertFalse(copy.exists(primary))
        XCTAssertEqual(try Data(contentsOf: pending), bytes)
    }

    func testDuplicateCheckoutIDsCannotBeRemovedUsingTheBackup() async throws {
        let copy = try await DownloadedVault(self)
        let config = VaultCatalogFile(home: copy.home)
        var catalog = try XCTUnwrap(config.read())
        try config.publish(catalog)
        let record = try XCTUnwrap(catalog.vaults.first)
        catalog.vaults.append(record)
        let bytes = try JSONEncoder().encode(catalog)
        let primary = try config.location("git-vaults.json")
        try bytes.write(to: primary)

        await copy.expectRefusal()

        XCTAssertEqual(try Data(contentsOf: primary), bytes)
    }

    func testRemovalClearsUndoIncludingDeletedFilesReceiptsAndOwnStartupPreview() async throws {
        let copy = try await DownloadedVault(self)
        try await copy.makeHistory()
        let files = [copy.history, copy.store.receipt, copy.store.entryRecovery.receipt, copy.cache.url]
        for file in files { XCTAssertTrue(copy.exists(file)) }
        let removed = try await copy.manager.removeCopy(copy.vault)
        XCTAssertEqual(removed.vaults, [copy.other])
        for file in files { XCTAssertFalse(copy.exists(file)) }
        XCTAssertFalse(copy.exists(copy.vault.root))
        XCTAssertTrue(copy.exists(copy.other.root))
        try Data("damaged primary".utf8).write(to: copy.home.appending(path: copy.fixture.catalog))
        let fallback = try await copy.fixture.store.start()
        XCTAssertEqual(fallback.vaults, [copy.other])
    }

    func testForgettingTheListingOnlyLeavesHistoryAndCacheAvailable() async throws {
        let copy = try await DownloadedVault(self)
        try await copy.makeHistory()
        _ = try await copy.manager.forget(copy.vault)
        XCTAssertTrue(copy.exists(copy.history))
        XCTAssertTrue(copy.exists(copy.vault.root))
        XCTAssertNotNil(copy.cache.read(copy.vault))
        try await copy.operations.undo()
        XCTAssertTrue(copy.exists(copy.vault.root.appending(path: "attachment.pdf")))
    }

    func testRemovalLeavesOtherVaultHistoryAndStartupPreviewIntact() async throws {
        let copy = try await DownloadedVault(self)
        let otherDisk = VaultDisk(root: copy.other.root, home: copy.home)
        let write = DraftWrite(path: "Notes/Home.md", content: "Typed", expected: "# Welcome")
        try await otherDisk.save(write)
        try copy.cache.save(StartupPreview(vault: copy.other, library: Library(notes: [])))
        let other = try await copy.fixture.store.select(copy.other.id)
        let updated = try await copy.manager.removeCopy(copy.vault)
        XCTAssertEqual(updated.active, other.active)
        XCTAssertNotNil(copy.cache.read(copy.other))
        try await VaultOperations(root: copy.other.root, home: copy.home).undo()
        let text = try await otherDisk.read("Notes/Home.md")
        XCTAssertEqual(text, "# Welcome")
    }

    func testPendingTextOrEntryOrCheckoutBlocksRemovalWithoutReplay() async throws {
        let copy = try await DownloadedVault(self)
        let git = copy.vault.root.appending(path: ".git/tolaria-checkout.json")
        for file in [git, copy.store.journal, copy.store.entryRecovery.journal] {
            try copy.write("pending", to: file)
            await copy.expectRefusal()
            XCTAssertEqual(try String(contentsOf: file, encoding: .utf8), "pending")
            try FileManager.default.removeItem(at: file)
        }
    }

    func testPendingDraftBlocksRemovalUntilRecovery() async throws {
        let copy = try await DownloadedVault(self)
        let history = try VaultOperationHistory(store: copy.store, directory: copy.history,
                                                settings: VaultListStore(home: copy.home, root: copy.vault.root),
                                                afterStep: { _ in })
        try history.stageDraft(DraftWrite(path: "A.md", content: "New", expected: "Old"))
        await copy.expectRefusal()
        try await copy.operations.recover()
        _ = try await copy.manager.removeCopy(copy.vault)
        XCTAssertFalse(copy.exists(copy.history))
    }

    func testInterruptedDeleteCannotBeSilentlyDiscarded() async throws {
        let copy = try await DownloadedVault(self)
        let operation = VaultOperations(root: copy.vault.root, home: copy.home) { _ in
            throw CocoaError(.fileWriteUnknown)
        }
        let attachment = copy.vault.root.appending(path: "attachment.pdf")
        try copy.write("PDF contents", to: attachment)
        let snapshot = try await copy.disk.snapshot()
        await expectVaultError {
            try await operation.perform(.delete(path: "attachment.pdf"), expecting: snapshot)
        }
        await copy.expectRefusal()
        try await copy.operations.recover()
        try await copy.operations.undo()
        XCTAssertEqual(try String(contentsOf: attachment, encoding: .utf8), "PDF contents")
    }

    func testHistoryAndCacheSymlinksNeverAuthorizeDeletingUnrelatedContents() async throws {
        let copy = try await DownloadedVault(self)
        for file in [copy.history, copy.cache.url, copy.store.receipt] {
            let directory = file.deletingLastPathComponent()
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            try FileManager.default.createSymbolicLink(at: file, withDestinationURL: copy.other.root)
            await copy.expectRefusal()
            XCTAssertTrue(copy.exists(copy.other.root.appending(path: "Notes/Home.md")))
            try FileManager.default.removeItem(at: file)
        }
    }

    func testUnrecognizedContentAtTheReceiptCannotBeDeletedAsMetadata() async throws {
        let copy = try await DownloadedVault(self)
        let unrelated = copy.store.receipt.appending(path: "private.bin")
        try copy.write("Untouched", to: unrelated)
        await copy.expectRefusal()
        XCTAssertEqual(try String(contentsOf: unrelated, encoding: .utf8), "Untouched")
    }

    func testInvalidHistoryIsPreservedForRecovery() async throws {
        let copy = try await DownloadedVault(self)
        let ledger = copy.history.appending(path: "history.json")
        try copy.write("Unknown history", to: ledger)
        await copy.expectRefusal()
        XCTAssertEqual(try String(contentsOf: ledger, encoding: .utf8), "Unknown history")
    }

    func testCancelledRemovalKeepsCheckoutAndHistory() async throws {
        let copy = try await DownloadedVault(self)
        try await copy.makeHistory()
        let task = Task {
            withUnsafeCurrentTask { $0?.cancel() }
            _ = try await copy.manager.removeCopy(copy.vault)
        }
        do {
            try await task.value
            XCTFail("Expected removal to stop")
        } catch is CancellationError {
            XCTAssertTrue(copy.exists(copy.vault.root))
            XCTAssertTrue(copy.exists(copy.history))
            XCTAssertNotNil(copy.cache.read(copy.vault))
        }
    }

    func testInterruptionBeforePublicationRestoresPrivateFilesAndCheckout() async throws {
        let copy = try await DownloadedVault(self)
        try await copy.makeHistory()
        let stage = copy.home.appending(path: "Library/Application Support/TolariaRemovals/" + copy.vault.id)
        try FileManager.default.createDirectory(at: stage, withIntermediateDirectories: true)
        try FileManager.default.moveItem(at: copy.vault.root, to: stage.appending(path: "checkout"))
        try FileManager.default.moveItem(at: copy.history, to: stage.appending(path: "history"))
        let reopened = try await copy.fixture.store.start()
        XCTAssertEqual(reopened.active, copy.vault)
        XCTAssertFalse(copy.exists(stage))
        try await copy.operations.undo()
        XCTAssertTrue(copy.exists(copy.vault.root.appending(path: "attachment.pdf")))
    }

    func testInterruptionAfterPublicationFinishesErasureOnReopen() async throws {
        let copy = try await DownloadedVault(self)
        try await copy.makeHistory()
        let stage = copy.home.appending(path: "Library/Application Support/TolariaRemovals/" + copy.vault.id)
        let config = VaultCatalogFile(home: copy.home)
        var catalog = try XCTUnwrap(config.read())
        try FileManager.default.createDirectory(at: stage, withIntermediateDirectories: true)
        try FileManager.default.moveItem(at: copy.vault.root, to: stage.appending(path: "checkout"))
        try FileManager.default.moveItem(at: copy.history, to: stage.appending(path: "history"))
        catalog.vaults.removeAll()
        catalog.activeId = nil
        try config.publish(catalog)
        let reopened = try await copy.fixture.store.start()
        XCTAssertEqual(reopened.vaults, [copy.other])
        XCTAssertFalse(copy.exists(stage))
        XCTAssertFalse(copy.exists(copy.vault.root))
    }

    func testPublicationFailureRollsBackMovedFiles() async throws {
        let copy = try await DownloadedVault(self)
        try await copy.makeHistory()
        let blocker = copy.home.appending(path: copy.fixture.catalog + ".pending")
        try FileManager.default.createDirectory(at: blocker, withIntermediateDirectories: false)
        await copy.expectRefusal()
        XCTAssertNotNil(copy.cache.read(copy.vault))
        XCTAssertTrue(copy.exists(copy.history))
        try await copy.operations.undo()
        XCTAssertTrue(copy.exists(copy.vault.root.appending(path: "attachment.pdf")))
    }
}

private struct DownloadedVault {
    let fixture: VaultStorageFixture
    let vault: Vault
    let other: Vault
    let history: URL
    let store: WorkspaceTextRecovery
    let manager: ManagedVaults
    var home: URL { fixture.home }
    var cache: StartupCache { StartupCache(home: home) }
    var disk: VaultDisk { VaultDisk(root: vault.root, home: home) }
    var operations: VaultOperations { VaultOperations(root: vault.root, home: home) }

    init(_ test: XCTestCase) async throws {
        fixture = try VaultStorageFixture(test)
        try fixture.seed()
        let initial = try await fixture.store.start()
        other = try XCTUnwrap(initial.active)
        manager = ManagedVaults(home: fixture.home)
        let download = try await manager.clone("https://github.com/tolaria-example/sample") { _, root in
            try FileManager.default.createDirectory(at: root.appending(path: ".git"), withIntermediateDirectories: true)
        }
        vault = try XCTUnwrap(download.library.active)
        history = try VaultOperationHistory.location(root: vault.root, home: fixture.home)
        store = try managedWorkspaceText(vault.root.absoluteString, home: fixture.home)
    }

    func makeHistory() async throws {
        try await disk.write("journal.md", source: "Text", expecting: nil)
        try await disk.delete("journal.md", expecting: "Text")
        try write("PDF contents", to: vault.root.appending(path: "attachment.pdf"))
        try await operations.perform(.delete(path: "attachment.pdf"), expecting: disk.snapshot())
        let note = Note(path: "private.md", source: "# Private", modified: Date())
        try cache.save(StartupPreview(vault: vault, library: Library(notes: [note])))
    }

    func exists(_ file: URL) -> Bool { FileManager.default.fileExists(atPath: file.path) }

    func write(_ value: String, to file: URL) throws {
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data(value.utf8).write(to: file)
    }

    func expectRefusal() async {
        await expectVaultError { _ = try await manager.removeCopy(vault) }
        XCTAssertTrue(exists(vault.root))
        XCTAssertEqual(try VaultCatalogFile(home: home).read()?.activeId, vault.id)
    }
}

extension CheckoutRemovalTests {
    func testSyncDraftBlocksDeletionAndKeepsUnpublishedBytes() async throws {
        let copy = try await DownloadedVault(self)
        let file = copy.history.appending(path: "sync-draft.json")
        try copy.write("Draft on device", to: file)
        await copy.expectRefusal()
        XCTAssertEqual(try String(contentsOf: file, encoding: .utf8), "Draft on device")
    }

    @MainActor
    func testRemovalRetainsReceiptUntilBothCopiesLosePrivatePaths() async throws {
        let copy = try await DownloadedVault(self)
        let history = try await copy.loadHistory()
        _ = try await copy.manager.removeCopy(copy.vault)
        XCTAssertTrue(copy.exists(copy.receipt))
        try await history.remove(copy.vault.id)
        try copy.assertPruned(history)
    }

    @MainActor
    func testColdStartRecoversDeathAfterPublishingRemovalBeforeErasure() async throws {
        let copy = try await DownloadedVault(self)
        _ = try await copy.loadHistory()
        let stage = copy.home.appending(path: "Library/Application Support/TolariaRemovals/" + copy.vault.id)
        let config = VaultCatalogFile(home: copy.home)
        var catalog = try XCTUnwrap(config.read())
        try FileManager.default.createDirectory(at: stage, withIntermediateDirectories: true)
        try FileManager.default.moveItem(at: copy.vault.root, to: stage.appending(path: "checkout"))
        catalog.vaults.removeAll()
        catalog.activeId = nil
        try config.publish(catalog)
        let reopened = SyncHistory(files: copy.files)
        await reopened.restore()
        try copy.assertPruned(reopened)
        XCTAssertFalse(copy.exists(stage))
    }

    @MainActor
    func testColdStartRetriesBlockedReceiptWithoutLosingOtherRecords() async throws {
        let copy = try await DownloadedVault(self)
        _ = try await copy.loadHistory()
        _ = try await copy.manager.removeCopy(copy.vault)
        let blocker = try VaultCatalogFile(home: copy.home).location("sync-history.json.pending")
        try FileManager.default.createDirectory(at: blocker, withIntermediateDirectories: false)
        let restarted = SyncHistory(files: copy.files)
        await restarted.restore()
        XCTAssertTrue(restarted.failed)
        XCTAssertTrue(copy.exists(copy.receipt))
        try FileManager.default.removeItem(at: blocker)
        await restarted.restore()
        try copy.assertPruned(restarted)
    }

    @MainActor
    func testLiveIdIsProtectedAndForgettingCannotActivateAnOldReceipt() async throws {
        let copy = try await DownloadedVault(self)
        _ = try await copy.loadHistory()
        let config = VaultCatalogFile(home: copy.home)
        let live = try XCTUnwrap(config.read())
        _ = try await copy.manager.removeCopy(copy.vault)
        try FileManager.default.createDirectory(at: copy.vault.root, withIntermediateDirectories: true)
        try config.publish(live)
        let reopened = SyncHistory(files: copy.files)
        await reopened.restore()
        XCTAssertEqual(reopened.records[copy.vault.id]?.localOnlyPaths, ["Private.md"])
        XCTAssertFalse(copy.exists(copy.receipt))
        _ = try await copy.manager.forget(copy.vault)
        let afterForget = SyncHistory(files: copy.files)
        await afterForget.restore()
        XCTAssertEqual(afterForget.records[copy.vault.id]?.localOnlyPaths, ["Private.md"])
    }

    @MainActor
    func testNoReceiptForForgettingAListing() async throws {
        let copy = try await DownloadedVault(self)
        _ = try await copy.loadHistory()
        _ = try await copy.manager.forget(copy.vault)
        let restarted = SyncHistory(files: copy.files)
        await restarted.restore()
        XCTAssertEqual(restarted.records[copy.vault.id]?.localOnlyPaths, ["Private.md"])
        XCTAssertFalse(copy.exists(copy.receipt))
    }
}

private extension DownloadedVault {
    var receipt: URL { home.appending(path: "Library/Application Support/TolariaRemovedCopies/" + vault.id) }
    var files: MobilePreferences { MobilePreferences(home: home) }

    @MainActor
    func loadHistory() async throws -> SyncHistory {
        let source = SyncHistory(files: files)
        await source.restore()
        source.patch(vault.id) { $0.classifyLocalFiles(["Private.md"], through: 0) }
        source.patch(other.id) { $0.mark(["Keep.md"]) }
        source.patch("unlisted") { $0.classifyLocalFiles(["Forgotten.md"], through: 0) }
        try await source.persist()
        return source
    }

    @MainActor
    func assertPruned(_ current: SyncHistory) throws {
        XCTAssertTrue(current.available)
        XCTAssertNil(current.records[vault.id])
        XCTAssertTrue(current.records[other.id]?.pending("Keep.md") == true)
        XCTAssertEqual(current.records["unlisted"]?.localOnlyPaths, ["Forgotten.md"])
        XCTAssertFalse(exists(receipt))
        let config = VaultCatalogFile(home: home)
        for suffix in ["", ".backup"] {
            let bytes = try Data(contentsOf: config.location("sync-history.json" + suffix))
            XCTAssertEqual(try JSONDecoder().decode([String: SyncRecord].self, from: bytes), current.records)
            XCTAssertNil(bytes.range(of: Data("Private.md".utf8)))
        }
    }
}
