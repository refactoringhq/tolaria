import XCTest
@testable import TolariaCore

extension VaultStore {
    /// Set up a fresh link for tests that require a newly installed working copy.
    func linkFolder(url: URL) throws -> VaultLibrary {
        guard case .created(let library) = try openFolder(url: url) else {
            throw WorkspaceFileError.externalChange
        }
        return library
    }
}

final class FolderImportTests: XCTestCase {
    private let copies = "Documents/Local Vaults"
    private let grants = "Library/Application Support/TolariaLinkedFolders"

    func testReopeningRegisteredFolderPreservesUnsyncedWorkAndTheConflictBaseline() async throws {
        let fixture = try await prepared()
        let source = fixture.home.appending(path: "Provider")
        let linked = try await fixture.store.linkFolder(url: source)
        let vault = try XCTUnwrap(linked.active)
        let session = try LinkedWorkspaceStore(home: fixture.home).session(vault.root.absoluteString)
        let originalGrant = try Data(contentsOf: session.stateFile)
        let draft = vault.root.appending(path: "Trip.md")
        try Data("Offline edit".utf8).write(to: draft)
        try fixture.write("Different edit", to: "Provider/Trip.md")
        _ = try await fixture.store.select("getting-started")

        guard case .existing(let target) = try await fixture.store.openFolder(url: source) else {
            return XCTFail("Created a second working copy")
        }
        XCTAssertEqual(target, vault)
        let prior = try await fixture.store.start()
        XCTAssertEqual(prior.active?.id, "getting-started")
        let staged = try await fixture.store.prepareSwitch(to: target, replacing: prior.active)
        _ = try await fixture.store.select(staged) {}
        let restarted = try await fixture.store.start()
        XCTAssertEqual(restarted.active, vault)
        XCTAssertEqual(try Data(contentsOf: session.stateFile), originalGrant)
        XCTAssertEqual(try children(fixture, grants), ["older.json", session.stateFile.lastPathComponent])
        XCTAssertThrowsError(try session.sync()) { error in
            guard case LinkedWorkspaceError.conflict = error else { return XCTFail("Expected conflict") }
        }
        XCTAssertEqual(try String(contentsOf: draft, encoding: .utf8), "Offline edit")
        XCTAssertEqual(try text(fixture, "Provider/Trip.md"), "Different edit")
    }

    func testSameNameAndContentsInAnotherFolderAreNotAnExistingLink() async throws {
        let fixture = try await prepared()
        let first = fixture.home.appending(path: "Provider")
        try fixture.write("Original", to: "Other/Provider/Trip.md")
        let second = fixture.home.appending(path: "Other/Provider")
        let original = try await fixture.store.linkFolder(url: first)
        let other = try await fixture.store.linkFolder(url: second)
        XCTAssertNotEqual(other.active?.id, original.active?.id)
        XCTAssertEqual(other.vaults.count, 3)
        guard case .existing(let target) = try await fixture.store.openFolder(url: second) else {
            return XCTFail("Created a second working copy")
        }
        XCTAssertEqual(target, other.active)
    }

    func testMissingRegisteredCopyDoesNotTriggerSilentReimport() async throws {
        let fixture = try await prepared()
        let source = fixture.home.appending(path: "Provider")
        let linked = try await fixture.store.linkFolder(url: source)
        let vault = try XCTUnwrap(linked.active)
        _ = try await fixture.store.select("getting-started")
        let held = fixture.home.appending(path: "Moved")
        try FileManager.default.moveItem(at: vault.root, to: held)
        await expectVaultError { _ = try await fixture.store.openFolder(url: source) }
        let current = try await fixture.store.start()
        XCTAssertEqual(current.vaults.map(\.id), linked.vaults.map(\.id))
        XCTAssertEqual(current.active?.id, "getting-started")
        XCTAssertEqual(try text(fixture, "Moved/Trip.md"), "Original")
    }

    func testDamagedRegisteredBookmarkDoesNotCreateAnotherDraft() async throws {
        let fixture = try await prepared()
        let source = fixture.home.appending(path: "Provider")
        let linked = try await fixture.store.linkFolder(url: source)
        let vault = try XCTUnwrap(linked.active)
        let grant = try LinkedWorkspaceStore(home: fixture.home).session(vault.root.absoluteString).stateFile
        try Data("Damaged".utf8).write(to: grant)
        _ = try await fixture.store.select("getting-started")
        await expectVaultError { _ = try await fixture.store.openFolder(url: source) }
        let current = try await fixture.store.start()
        XCTAssertEqual(current.vaults, linked.vaults)
        XCTAssertEqual(current.active?.id, "getting-started")
        XCTAssertEqual(try Data(contentsOf: grant), Data("Damaged".utf8))
    }

    func testDuplicateHistoricalLinksRequireExplicitSelectionUnlessAlreadyActive() async throws {
        let fixture = try await prepared()
        let source = fixture.home.appending(path: "Provider")
        let linked = try await fixture.store.linkFolder(url: source)
        let first = try XCTUnwrap(linked.active)
        let duplicate = try await fixture.store.create(name: "Other draft")
        let second = try XCTUnwrap(duplicate.active)
        let bookmarks = LinkedWorkspaceStore(home: fixture.home)
        try FileManager.default.copyItem(at: bookmarks.session(first.root.absoluteString).stateFile,
                                         to: bookmarks.session(second.root.absoluteString).stateFile)
        let draft = second.root.appending(path: "Trip.md")
        try Data("Other edit".utf8).write(to: draft)
        guard case .existing(let target) = try await fixture.store.openFolder(url: source) else {
            return XCTFail("Created a second working copy")
        }
        XCTAssertEqual(target, second)
        _ = try await fixture.store.select("getting-started")
        await expectVaultError { _ = try await fixture.store.openFolder(url: source) }
        let current = try await fixture.store.start()
        XCTAssertEqual(current.active?.id, "getting-started")
        XCTAssertEqual(current.vaults, duplicate.vaults)
        XCTAssertEqual(try String(contentsOf: draft, encoding: .utf8), "Other edit")
        XCTAssertEqual(try text(fixture, "Provider/Trip.md"), "Original")
    }

    func testInvalidTextLeavesNoCopyOrBookmarkAndARepairedRetrySyncs() async throws {
        let fixture = try await prepared()
        let note = fixture.home.appending(path: "Provider/Trip.md")
        let bytes = Data([0xff, 0x00, 0x80])
        try bytes.write(to: note)
        try await checkFailure(fixture, stage: .importFolder)
        XCTAssertEqual(try Data(contentsOf: note), bytes)
        try fixture.write("Original", to: "Provider/Trip.md")
        try await checkRetry(fixture)
    }

    func testFailedCatalogBackupLeavesTheOriginalVaultAndNoExtraPair() async throws {
        let fixture = try await prepared()
        let blocked = fixture.home.appending(path: fixture.catalog + ".backup")
        try FileManager.default.createDirectory(at: blocked, withIntermediateDirectories: false)
        try await checkFailure(fixture, stage: .catalog)
        try FileManager.default.removeItem(at: blocked)
        try await checkRetry(fixture)
    }

    func testCannotImportTheDirectoryThatWillContainTheWorkingCopy() async throws {
        let fixture = try await prepared()
        try await checkFailure(fixture, stage: .importFolder, folder: copies)
    }

    func testCannotLinkTheLiveCatalogOrItsSubdirectoriesAsProviderData() async throws {
        let fixture = try await prepared()
        let folder = "Documents/.tolaria-mobile-config"
        try fixture.write("Private settings", to: folder + "/Settings/Private.md")
        try await checkFailure(fixture, stage: .importFolder, folder: folder)
        try await checkFailure(fixture, stage: .importFolder, folder: folder + "/Settings")
        XCTAssertEqual(try text(fixture, folder + "/Settings/Private.md"), "Private settings")
    }

    func testFailedCreationDoesNotAddAnEmptyDirectory() async throws {
        let fixture = try await prepared()
        let blocked = fixture.home.appending(path: fixture.catalog + ".backup")
        try FileManager.default.createDirectory(at: blocked, withIntermediateDirectories: false)
        await expectVaultError { _ = try await fixture.store.create(name: "New folder") }
        XCTAssertEqual(try children(fixture, copies), ["getting-started", "local-older"])
    }

    func testCancellationWhileWaitingToImportKeepsThePreviousSelection() async throws {
        let fixture = try await prepared()
        let source = fixture.home.appending(path: "Provider")
        let operation = Task {
            withUnsafeCurrentTask { $0?.cancel() }
            return try await fixture.store.linkFolder(url: source)
        }
        do {
            _ = try await operation.value
            XCTFail("Cancelled folder opened")
        } catch is CancellationError {}
        let reopened = try await fixture.store.start()
        XCTAssertEqual(reopened.active?.id, "getting-started")
        XCTAssertEqual(try children(fixture, copies), ["getting-started", "local-older"])
        XCTAssertEqual(try children(fixture, grants), ["older.json"])
    }

    func testDeletedProviderBookmarkDoesNotBlockOpeningADifferentFolder() async throws {
        let fixture = try await prepared()
        let removed = fixture.home.appending(path: "Provider")
        _ = try await fixture.store.linkFolder(url: removed)
        try FileManager.default.removeItem(at: removed)
        try fixture.write("Fresh", to: "Other/Note.md")
        let other = fixture.home.appending(path: "Other")
        let created = try await fixture.store.linkFolder(url: other)
        XCTAssertEqual(created.active?.label, "Other")
        XCTAssertEqual(try String(contentsOf: XCTUnwrap(created.active).root.appending(path: "Note.md"),
                                  encoding: .utf8), "Fresh")
    }

    func testReopeningARenamedFolderRenewsStaleBookmarkAndPreservesUnsyncedWork() async throws {
        let fixture = try await prepared()
        let original = fixture.home.appending(path: "Provider")
        let linked = try await fixture.store.linkFolder(url: original)
        let vault = try XCTUnwrap(linked.active)
        let draft = vault.root.appending(path: "Trip.md")
        try Data("Offline edit".utf8).write(to: draft)
        let renamed = fixture.home.appending(path: "RenamedProvider")
        try FileManager.default.moveItem(at: original, to: renamed)
        _ = try await fixture.store.select("getting-started")

        guard case .existing(let target) = try await fixture.store.openFolder(url: renamed) else {
            return XCTFail("Created a duplicate copy instead of renewing stale bookmark")
        }
        XCTAssertEqual(target, vault)
        XCTAssertEqual(try String(contentsOf: draft, encoding: .utf8), "Offline edit")
        let session = try LinkedWorkspaceStore(home: fixture.home).session(vault.root.absoluteString)
        let state = try JSONDecoder().decode(LinkedWorkspaceState.self, from: Data(contentsOf: session.stateFile))
        var stale = false
        let resolved = try URL(resolvingBookmarkData: state.bookmark, options: .withoutUI, bookmarkDataIsStale: &stale)
        XCTAssertFalse(stale)
        XCTAssertEqual(resolved.resolvingSymlinksInPath().path, renamed.resolvingSymlinksInPath().path)
    }

    func testDeletedAndRecreatedFolderAtSamePathDoesNotHijackExistingBookmark() async throws {
        let fixture = try await prepared()
        let folder = fixture.home.appending(path: "Provider")
        let linked = try await fixture.store.linkFolder(url: folder)
        let vault = try XCTUnwrap(linked.active)
        let session = try LinkedWorkspaceStore(home: fixture.home).session(vault.root.absoluteString)
        let originalGrant = try Data(contentsOf: session.stateFile)
        _ = try await fixture.store.select("getting-started")
        try FileManager.default.removeItem(at: folder)
        try fixture.write("Unrelated", to: "Provider/Fresh.md")

        guard case .created(let created) = try await fixture.store.openFolder(url: folder) else {
            return XCTFail("Hijacked existing bookmark for a deleted-and-recreated folder")
        }
        let recreated = try XCTUnwrap(created.active)
        XCTAssertNotEqual(recreated, vault)
        XCTAssertEqual(try Data(contentsOf: session.stateFile), originalGrant)
        XCTAssertEqual(try String(contentsOf: vault.root.appending(path: "Trip.md"), encoding: .utf8), "Original")
        XCTAssertEqual(try String(contentsOf: recreated.root.appending(path: "Fresh.md"), encoding: .utf8), "Unrelated")
        XCTAssertThrowsError(try session.sync())
        XCTAssertEqual(try Data(contentsOf: session.stateFile), originalGrant)
        XCTAssertEqual(try String(contentsOf: folder.appending(path: "Fresh.md"), encoding: .utf8), "Unrelated")
    }
}

private extension FolderImportTests {
    func prepared() async throws -> VaultStorageFixture {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        _ = try await fixture.store.start()
        try fixture.write("Original", to: "Provider/Trip.md")
        try fixture.write("Unlisted draft", to: copies + "/local-older/Private.md")
        try fixture.write("Unrelated state", to: grants + "/older.json")
        return fixture
    }

    func checkFailure(
        _ fixture: VaultStorageFixture, stage: TelemetryEvent.Stage, folder: String = "Provider"
    ) async throws {
        let primary = fixture.home.appending(path: fixture.catalog)
        let before = try Data(contentsOf: primary)
        do {
            _ = try await fixture.store.linkFolder(url: fixture.home.appending(path: folder))
            XCTFail("Accepted the failed import")
        } catch let failure as FolderOpenFailure {
            XCTAssertEqual(failure.stage, stage)
        }
        XCTAssertEqual(try Data(contentsOf: primary), before)
        let reopened = try await fixture.store.start()
        XCTAssertEqual(reopened.active?.id, "getting-started")
        XCTAssertEqual(try children(fixture, copies), ["getting-started", "local-older"])
        XCTAssertEqual(try children(fixture, grants), ["older.json"])
        XCTAssertEqual(try text(fixture, copies + "/local-older/Private.md"), "Unlisted draft")
        XCTAssertEqual(try text(fixture, grants + "/older.json"), "Unrelated state")
    }

    func checkRetry(_ fixture: VaultStorageFixture) async throws {
        let source = fixture.home.appending(path: "Provider")
        let imported = try await fixture.store.linkFolder(url: source)
        let active = try XCTUnwrap(imported.active)
        let reopened = try await fixture.store.start()
        XCTAssertEqual(reopened.active, active)
        let session = try LinkedWorkspaceStore(home: fixture.home).session(active.root.absoluteString)
        XCTAssertEqual(try children(fixture, copies), ["getting-started", "local-older", active.root.lastPathComponent])
        XCTAssertEqual(try children(fixture, grants), ["older.json", session.stateFile.lastPathComponent])
        let note = active.root.appending(path: "Trip.md")
        XCTAssertEqual(try String(contentsOf: note, encoding: .utf8), "Original")
        try fixture.write("Edited outside", to: "Provider/Trip.md")
        XCTAssertTrue(try session.sync())
        XCTAssertEqual(try String(contentsOf: note, encoding: .utf8), "Edited outside")
        try Data("Edited inside".utf8).write(to: note)
        XCTAssertFalse(try session.sync())
        XCTAssertEqual(try text(fixture, "Provider/Trip.md"), "Edited inside")
    }

    func children(_ fixture: VaultStorageFixture, _ path: String) throws -> Set<String> {
        try Set(FileManager.default.contentsOfDirectory(atPath: fixture.home.appending(path: path).path))
    }

    func text(_ fixture: VaultStorageFixture, _ path: String) throws -> String {
        try String(contentsOf: fixture.home.appending(path: path), encoding: .utf8)
    }
}
