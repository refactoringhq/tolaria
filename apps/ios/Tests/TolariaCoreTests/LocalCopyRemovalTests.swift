import XCTest
@testable import TolariaCore

final class LocalCopyRemovalTests: XCTestCase {
    func testDeletingALinkedCopyNeverTouchesProviderOrConflictBackups() async throws {
        let copy = try await LocalVaultFixture(self, linked: true)
        let backup = copy.bookmark.deletingPathExtension().appendingPathExtension("resolutions")
        try FileManager.default.createDirectory(at: backup, withIntermediateDirectories: false)
        try Data("Unique version".utf8).write(to: backup.appending(path: "Old.md"))
        let approval = try await copy.manager.reviewLocalCopy(copy.vault)
        XCTAssertTrue(approval.linked)
        let revised = try await copy.manager.removeLocalCopy(approval)
        XCTAssertEqual(revised.vaults, [copy.starter])
        XCTAssertNil(revised.active)
        XCTAssertFalse(copy.exists(copy.vault.root))
        XCTAssertFalse(copy.exists(copy.bookmark))
        XCTAssertEqual(try copy.read(backup.appending(path: "Old.md")), "Unique version")
        XCTAssertEqual(try copy.read(copy.provider), "From Files")
        XCTAssertTrue(copy.exists(copy.starter.root))
        try copy.fixture.write("broken", to: copy.fixture.catalog)
        let reopened = try await copy.fixture.store.start()
        XCTAssertEqual(reopened.vaults, [copy.starter])
        XCTAssertNil(reopened.active)
    }

    func testDeletingLocalAndGitCopiesStillWorksAfterAnotherProviderFolderIsDeleted() async throws {
        let copy = try await LocalVaultFixture(self, linked: true)
        try FileManager.default.removeItem(at: copy.provider.deletingLastPathComponent())
        let approval = try await copy.manager.reviewLocalCopy(copy.vault)
        XCTAssertTrue(approval.linked)
        let download = try await copy.manager.clone("https://github.com/tolaria-example/sample") { _, root in
            try FileManager.default.createDirectory(at: root.appending(path: ".git"), withIntermediateDirectories: true)
        }
        let checkout = try XCTUnwrap(download.library.active)
        let afterGit = try await copy.manager.removeCopy(checkout)
        XCTAssertFalse(afterGit.vaults.contains(checkout))
        let afterLocal = try await copy.manager.removeLocalCopy(approval)
        XCTAssertEqual(afterLocal.vaults, [copy.starter])
        XCTAssertFalse(copy.exists(copy.vault.root))
        XCTAssertFalse(copy.exists(copy.bookmark))
    }

    func testInterruptionBeforeCommitRestoresBothFilesAndBookmark() async throws {
        let copy = try await LocalVaultFixture(self, linked: true)
        let grant = try Data(contentsOf: copy.bookmark)
        let stage = try copy.stageRemoval()
        try await copy.checkActive()
        XCTAssertEqual(try copy.read(copy.note), "From Files")
        XCTAssertEqual(try Data(contentsOf: copy.bookmark), grant)
        XCTAssertFalse(copy.exists(stage))
        XCTAssertEqual(try CheckoutCleanup(config: copy.config).pendingRemovals(), [])
    }

    func testInterruptionAfterCommitFinishesCleanupAndRepairsTheCatalogBackup() async throws {
        let copy = try await LocalVaultFixture(self, linked: true)
        var catalog = try XCTUnwrap(copy.config.read())
        let stage = try copy.stageRemoval()
        catalog.localVaults?.removeAll { $0.id == copy.vault.id }
        catalog.activate(copy.starter)
        try copy.config.publish(catalog)
        let reopened = try await copy.fixture.store.start()
        XCTAssertEqual(reopened.vaults, [copy.starter])
        XCTAssertFalse(copy.exists(stage))
        XCTAssertFalse(copy.exists(copy.bookmark))
        XCTAssertEqual(try copy.read(copy.provider), "From Files")
        let cleanup = CheckoutCleanup(config: copy.config)
        XCTAssertEqual(try cleanup.pendingRemovals(), [copy.vault.id])
        try cleanup.acknowledgeRemoval(copy.vault.id)
        XCTAssertEqual(try cleanup.pendingRemovals(), [])
        try copy.fixture.write("broken", to: copy.fixture.catalog)
        let fallback = try await copy.fixture.store.start()
        XCTAssertEqual(fallback.vaults, [copy.starter])
    }

    func testCrashRecoveryRejectsAReplacementInsteadOfOverwritingIt() async throws {
        let copy = try await LocalVaultFixture(self, linked: true)
        let stage = try copy.stageRemoval()
        try copy.fixture.write("Replacement", to: "Documents/" + copy.relative + "/Note.md")
        await expectVaultError { _ = try await copy.fixture.store.start() }
        XCTAssertEqual(try copy.read(copy.note), "Replacement")
        XCTAssertEqual(try copy.read(stage.appending(path: "checkout/Note.md")), "From Files")
        XCTAssertTrue(copy.exists(stage.appending(path: "bookmark")))
    }

    func testUnverifiableCatalogCannotAuthorizeLocalErasure() async throws {
        let copy = try await LocalVaultFixture(self)
        let approval = try await copy.manager.reviewLocalCopy(copy.vault)
        let catalog = try XCTUnwrap(copy.config.read())
        try copy.config.publish(catalog)
        try copy.fixture.write("bad", to: copy.fixture.catalog)
        await expectVaultError { _ = try await copy.manager.removeLocalCopy(approval) }
        XCTAssertEqual(try copy.read(copy.note), "Only copy")
    }

    func testOtherVaultProviderNestedInsideTheCopyBlocksApprovalAndConfirmation() async throws {
        let copy = try await LocalVaultFixture(self)
        let approval = try await copy.manager.reviewLocalCopy(copy.vault)
        let folder = copy.vault.root.appending(path: "Other")
        try copy.fixture.write("Shared draft", to: "Documents/" + copy.relative + "/Other/Shared.md")
        let linked = try await copy.fixture.store.linkFolder(url: folder)
        let sibling = try XCTUnwrap(linked.active)
        await expectVaultError { _ = try await copy.manager.reviewLocalCopy(copy.vault) }
        await expectVaultError { _ = try await copy.manager.removeLocalCopy(approval) }
        XCTAssertEqual(try copy.read(folder.appending(path: "Shared.md")), "Shared draft")
        XCTAssertTrue(copy.exists(sibling.root))
    }

    func testNewProviderOverlappingAlreadyReviewedBytesBlocksDeletion() async throws {
        let copy = try await LocalVaultFixture(self)
        let approval = try await copy.manager.reviewLocalCopy(copy.vault)
        _ = try await copy.fixture.store.linkFolder(url: copy.vault.root)
        await expectVaultError { _ = try await copy.manager.removeLocalCopy(approval) }
        XCTAssertEqual(try copy.read(copy.note), "Only copy")
    }

    func testInterruptedRestoreDoesNotAttachOldBookmarkToNewFolder() async throws {
        let copy = try await LocalVaultFixture(self, linked: true)
        let stage = try copy.stageRemoval()
        try relocateWorkspaceEntry(stage.appending(path: "checkout"), copy.vault.root)
        try relocateWorkspaceEntry(copy.vault.root, copy.fixture.home.appending(path: "Moved"))
        try copy.fixture.write("Replacement", to: "Documents/" + copy.relative + "/Note.md")
        await expectVaultError { _ = try await copy.fixture.store.start() }
        XCTAssertFalse(copy.exists(copy.bookmark))
        XCTAssertTrue(copy.exists(stage.appending(path: "bookmark")))
        XCTAssertEqual(try copy.read(copy.note), "Replacement")
    }

    func testInterruptedRestoreCanResumeOnTheOriginalDirectory() async throws {
        let copy = try await LocalVaultFixture(self, linked: true)
        let stage = try copy.stageRemoval()
        try relocateWorkspaceEntry(stage.appending(path: "checkout"), copy.vault.root)
        try await copy.checkActive()
        XCTAssertTrue(copy.exists(copy.bookmark))
        XCTAssertFalse(copy.exists(stage))
    }

    func testForgettingAListingDoesNotDiscardProtectionOfItsProvider() async throws {
        let copy = try await LocalVaultFixture(self)
        let approval = try await copy.manager.reviewLocalCopy(copy.vault)
        let linked = try await copy.fixture.store.linkFolder(url: copy.vault.root)
        let sibling = try XCTUnwrap(linked.active)
        _ = try await copy.manager.forget(sibling)
        await expectVaultError { _ = try await copy.manager.reviewLocalCopy(copy.vault) }
        await expectVaultError { _ = try await copy.manager.removeLocalCopy(approval) }
        XCTAssertEqual(try copy.read(copy.note), "Only copy")
    }

    func testGitCopyCannotEraseAProviderUsedByALinkedLocalVault() async throws {
        let copy = try await LocalVaultFixture(self)
        let download = try await copy.manager.clone("https://github.com/tolaria-example/sample") { _, root in
            try FileManager.default.createDirectory(at: root.appending(path: ".git"), withIntermediateDirectories: true)
            try FileManager.default.createDirectory(at: root.appending(path: "Shared"),
                                                    withIntermediateDirectories: false)
        }
        let checkout = try XCTUnwrap(download.library.active)
        let folder = checkout.root.appending(path: "Shared")
        let note = folder.appending(path: "Team.md")
        try Data("Shared draft".utf8).write(to: note)
        _ = try await copy.fixture.store.linkFolder(url: folder)
        await expectVaultError { _ = try await copy.manager.removeCopy(checkout) }
        XCTAssertEqual(try copy.read(note), "Shared draft")
    }

    func testFilesEditWhileWaitingForCoordinationLeavesGrantAndCatalogAvailable() async throws {
        let copy = try await LocalVaultFixture(self, linked: true)
        let approval = try await copy.manager.reviewLocalCopy(copy.vault)
        var catalog = try XCTUnwrap(copy.config.read())
        catalog.localVaults?.removeAll { $0.id == copy.vault.id }
        catalog.activate(copy.starter)
        let cleanup = CheckoutCleanup(config: copy.config)
        let grant = try Data(contentsOf: copy.bookmark)
        try Data("Late edit".utf8).write(to: copy.note)
        XCTAssertThrowsError(try cleanup.remove(copy.vault, publishing: catalog, approval: approval))
        XCTAssertEqual(try copy.read(copy.note), "Late edit")
        XCTAssertEqual(try Data(contentsOf: copy.bookmark), grant)
        try await copy.checkActive()
    }

}

extension LocalCopyRemovalTests {
    func testAnInterruptedMarkerBeforeStagingDoesNotBlockTheVaultList() async throws {
        let copy = try await LocalVaultFixture(self)
        let path = "Library/Application Support/TolariaRemovals/" + copy.vault.id
        try copy.fixture.write("", to: path + "/local.txt")
        try await copy.checkActive()
        XCTAssertEqual(try copy.read(copy.note), "Only copy")
        XCTAssertFalse(copy.exists(copy.fixture.home.appending(path: path)))
    }

    func testAnArbitraryLookalikeDirectoryIsNotProofOfOwnership() async throws {
        let copy = try await LocalVaultFixture(self)
        let relative = "Local Vaults/local-cafe"
        try copy.fixture.write("Personal", to: "Documents/" + relative + "/Note.md")
        var saved = try XCTUnwrap(copy.config.read())
        saved.appendLocal(VaultRecord(id: "import", label: "Personal", directory: relative))
        try copy.config.publish(saved)
        let library = try await copy.fixture.store.start()
        let imported = try XCTUnwrap(library.active)
        await expectVaultError { _ = try await copy.manager.reviewLocalCopy(imported) }
        XCTAssertEqual(try copy.read(imported.root.appending(path: "Note.md")), "Personal")
    }

    func testListingOnlyLeavesBothCopiesAndTheBookmark() async throws {
        let copy = try await LocalVaultFixture(self, linked: true)
        let before = try Data(contentsOf: copy.bookmark)
        _ = try await copy.manager.reviewLocalCopy(copy.vault)
        _ = try await copy.manager.forget(copy.vault)
        XCTAssertEqual(try copy.read(copy.note), "From Files")
        XCTAssertEqual(try copy.read(copy.provider), "From Files")
        XCTAssertEqual(try Data(contentsOf: copy.bookmark), before)
    }

    func testARevisedDocumentOrBookmarkInvalidatesConfirmation() async throws {
        let copy = try await LocalVaultFixture(self, linked: true)
        let approval = try await copy.manager.reviewLocalCopy(copy.vault)
        try Data("Revised after review".utf8).write(to: copy.note)
        await expectVaultError { _ = try await copy.manager.removeLocalCopy(approval) }
        let updated = try await copy.manager.reviewLocalCopy(copy.vault)
        try Data("Replaced".utf8).write(to: copy.bookmark)
        await expectVaultError { _ = try await copy.manager.removeLocalCopy(updated) }
        XCTAssertEqual(try copy.read(copy.note), "Revised after review")
        XCTAssertEqual(try copy.read(copy.provider), "From Files")
        try await copy.checkActive()
    }

    func testRecreatedDirectoryWithMatchingBytesDoesNotInheritConsent() async throws {
        let copy = try await LocalVaultFixture(self)
        let approval = try await copy.manager.reviewLocalCopy(copy.vault)
        let moved = copy.fixture.home.appending(path: "Previous")
        try FileManager.default.moveItem(at: copy.vault.root, to: moved)
        try FileManager.default.copyItem(at: moved, to: copy.vault.root)
        await expectVaultError { _ = try await copy.manager.removeLocalCopy(approval) }
        try await copy.checkActive()
        XCTAssertEqual(try copy.read(copy.note), "Only copy")
    }

    func testStarterLegacyAndMultipleListingsAtOneRootCannotAuthorizeRemoval() async throws {
        let copy = try await LocalVaultFixture(self)
        await expectVaultError { _ = try await copy.manager.reviewLocalCopy(copy.starter) }
        let prior = try await copy.manager.reviewLocalCopy(copy.vault)
        try copy.fixture.write("Old notes", to: "Documents/Tolaria Vault/Draft.md")
        var saved = try XCTUnwrap(copy.config.read())
        saved.appendLocal(VaultRecord(id: "local-legacy", label: "Legacy", directory: "Tolaria Vault"))
        saved.appendLocal(VaultRecord(id: "alias", label: "Other", directory: copy.relative))
        try copy.config.publish(saved)
        let all = try saved.library(home: copy.fixture.home)
        let legacy = try XCTUnwrap(all.vaults.first(where: { $0.id == "local-legacy" }))
        await expectVaultError { _ = try await copy.manager.reviewLocalCopy(legacy) }
        await expectVaultError { _ = try await copy.manager.reviewLocalCopy(copy.vault) }
        await expectVaultError { _ = try await copy.manager.removeLocalCopy(prior) }
        XCTAssertEqual(try copy.read(copy.note), "Only copy")
    }

    func testPendingWritesAndConflictResolutionsPreventRemoval() async throws {
        let copy = try await LocalVaultFixture(self, linked: true)
        let history = try VaultOperationHistory.location(root: copy.vault.root, home: copy.fixture.home)
        let text = try managedWorkspaceText(copy.vault.root.absoluteString, home: copy.fixture.home)
        let files = [copy.bookmark.appendingPathExtension("resolution.json"), text.journal,
                     text.entryRecovery.journal, history.appending(path: "sync-draft.json")]
        for item in files {
            let approval = try await copy.manager.reviewLocalCopy(copy.vault)
            try FileManager.default.createDirectory(at: item.deletingLastPathComponent(),
                                                    withIntermediateDirectories: true)
            try Data("Pending".utf8).write(to: item)
            await expectVaultError { _ = try await copy.manager.removeLocalCopy(approval) }
            XCTAssertEqual(try copy.read(item), "Pending")
            try FileManager.default.removeItem(at: item)
            try await copy.checkActive()
        }
    }

    func testCatalogFailureRestoresTheAppCopyAndItsGrant() async throws {
        let copy = try await LocalVaultFixture(self, linked: true)
        let approval = try await copy.manager.reviewLocalCopy(copy.vault)
        let before = try Data(contentsOf: copy.bookmark)
        let blocked = try copy.config.location("git-vaults.json.pending")
        try FileManager.default.createDirectory(at: blocked, withIntermediateDirectories: false)
        await expectVaultError { _ = try await copy.manager.removeLocalCopy(approval) }
        try await copy.checkActive()
        XCTAssertEqual(try Data(contentsOf: copy.bookmark), before)
        XCTAssertEqual(try copy.read(copy.note), "From Files")
        XCTAssertEqual(try copy.read(copy.provider), "From Files")
    }

    func testLegacyCatalogIDCanDifferFromTheActualCopyDirectory() async throws {
        let copy = try await LocalVaultFixture(self)
        var catalog = try XCTUnwrap(copy.config.read())
        catalog.localVaults?.removeAll(where: { $0.id == copy.vault.id })
        catalog.appendLocal(VaultRecord(id: "local-alias", label: "Local", directory: copy.relative))
        catalog.activate(copy.starter)
        try copy.config.publish(catalog)
        let library = try await copy.fixture.store.start()
        let alias = try XCTUnwrap(library.vaults.first { $0.id == "local-alias" })
        let approval = try await copy.manager.reviewLocalCopy(alias)
        XCTAssertFalse(approval.linked)
        let revised = try await copy.manager.removeLocalCopy(approval)
        XCTAssertEqual(revised.active, copy.starter)
        XCTAssertFalse(copy.exists(copy.vault.root))
        let cleanup = CheckoutCleanup(config: copy.config)
        XCTAssertEqual(try cleanup.pendingRemovals(), [alias.id])
        try FileManager.default.createDirectory(at: copy.vault.root, withIntermediateDirectories: false)
        XCTAssertEqual(try cleanup.pendingRemovals(), [])
    }
}

private struct LocalVaultFixture {
    let fixture: VaultStorageFixture
    let starter: Vault
    let vault: Vault
    let manager: ManagedVaults
    let bookmark: URL
    var config: VaultCatalogFile { VaultCatalogFile(home: fixture.home) }
    var provider: URL { fixture.home.appending(path: "Provider/Note.md") }
    var note: URL { vault.root.appending(path: "Note.md") }
    var relative: String { "Local Vaults/" + vault.root.lastPathComponent }

    init(_ test: XCTestCase, linked: Bool = false) async throws {
        fixture = try VaultStorageFixture(test)
        try fixture.seed()
        let initial = try await fixture.store.start()
        starter = try XCTUnwrap(initial.active)
        let library: VaultLibrary
        if linked {
            try fixture.write("From Files", to: "Provider/Note.md")
            library = try await fixture.store.linkFolder(url: fixture.home.appending(path: "Provider"))
        } else {
            library = try await fixture.store.create(name: "Local")
        }
        vault = try XCTUnwrap(library.active)
        manager = ManagedVaults(home: fixture.home)
        bookmark = try LinkedWorkspaceStore(home: fixture.home).session(vault.root.absoluteString).stateFile
        if !linked { try Data("Only copy".utf8).write(to: note) }
    }

    func stageRemoval() throws -> URL {
        let path = "Library/Application Support/TolariaRemovals/" + vault.id
        let folder = fixture.home.appending(path: path)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try RemovalTarget(vault).mark(folder, identity: LocalEntryIdentity(vault.root))
        try relocateWorkspaceEntry(vault.root, folder.appending(path: "checkout"))
        try relocateWorkspaceEntry(bookmark, folder.appending(path: "bookmark"))
        return folder
    }

    func read(_ url: URL) throws -> String { try String(contentsOf: url, encoding: .utf8) }
    func exists(_ url: URL) -> Bool { FileManager.default.fileExists(atPath: url.path) }

    func checkActive() async throws {
        let library = try await fixture.store.start()
        XCTAssertEqual(library.active, vault)
        XCTAssertTrue(exists(vault.root))
    }
}
