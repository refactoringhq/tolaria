import XCTest
@testable import TolariaCore

final class StartupDraftConflictTests: XCTestCase {
    let path = "Notes/Plan.md"
    let original = "# Plan\r\n"
    let draft = "---\r\ncustom: \"true\"\r\n---\r\n# My draft 🌿\r\n"
    let external = "# Their edits\n"

    func testRetryKeepsAnInterruptedSaveUntilExplicitResolution() async throws {
        let data = try await interrupted()
        let journal = try Data(contentsOf: data.store.journal)
        await expectVaultError { _ = try await data.fixture.store.start() }
        let conflict = try data.inspect()
        XCTAssertEqual(conflict.path, path)
        XCTAssertEqual(try Data(contentsOf: data.store.journal), journal)
        try conflict.keepBoth(home: data.fixture.home)
        let first = try await data.reopen()
        XCTAssertEqual(first.files.count, 2)
        XCTAssertEqual(first.files.first { $0.path == path }?.source, external)
        let copy = try XCTUnwrap(first.files.first { $0.path != path })
        XCTAssertEqual(Data(try XCTUnwrap(copy.source).utf8), Data(draft.utf8))
        let protection = VaultUploadProtection(directory: data.directory)
        XCTAssertEqual(try protection.paths(), [copy.path])
        let second = try await data.reopen()
        XCTAssertEqual(second.files.map(\.path), first.files.map(\.path))
        XCTAssertThrowsError(try conflict.keepBoth(home: data.fixture.home))
    }

    func testDistinctDraftsSurviveASecondInterruptionAfterTheCopy() async throws {
        let data = try await interrupted()
        let latest = "# Later\n\nLine two."
        let session = UUID()
        try await data.fixture.disk.deferWrite(path: path, original: original, text: latest, session: session)
        let conflict = try data.inspect()
        let copy = try DraftRescue.restore(Data(latest.utf8), token: session, root: data.vault.root,
                                           directory: data.directory)
        try conflict.keepBoth(home: data.fixture.home)
        let result = try await data.reopen()
        XCTAssertEqual(result.files.count, 3)
        XCTAssertTrue(result.files.contains { $0.source == draft })
        XCTAssertEqual(result.files.first { $0.path == copy }?.source, latest)
        XCTAssertEqual(result.files.first { $0.path == path }?.source, external)
    }

    func testOlderTransferCannotHideTheJournalOrOverwriteAnExternallyRestoredBase() async throws {
        let data = try await interrupted()
        try await data.fixture.disk.deferWrite(path: path, original: original, text: "# Early", session: UUID())
        try data.inspect().keepBoth(home: data.fixture.home)
        try data.write(original)
        let result = try await data.reopen()
        XCTAssertEqual(result.files.first { $0.path == path }?.source, original)
        XCTAssertEqual(Set(result.files.compactMap(\.source)), [original, "# Early", draft])
        let protected = try VaultUploadProtection(directory: data.directory).paths()
        XCTAssertEqual(protected, Set(result.files.map(\.path)).subtracting([path]))
    }

    func testIdenticalDeferredBytesUseOneCopyWithoutLaterReplay() async throws {
        let data = try await interrupted()
        try await data.fixture.disk.deferWrite(path: path, original: original, text: draft, session: UUID())
        try data.inspect().keepBoth(home: data.fixture.home)
        try data.write(original)
        let result = try await data.reopen()
        XCTAssertEqual(result.files.count, 2)
        XCTAssertEqual(result.files.first { $0.path == path }?.source, original)
        XCTAssertEqual(result.files.first { $0.path != path }?.source, draft)
    }

    func testLaterTypingInvalidatesAnEarlierDecision() async throws {
        let data = try await interrupted()
        let conflict = try data.inspect()
        try await data.fixture.disk.deferWrite(path: path, original: original, text: "Later", session: UUID())
        XCTAssertThrowsError(try conflict.keepBoth(home: data.fixture.home))
        XCTAssertEqual(try VaultUploadProtection(directory: data.directory).paths(), [])
    }

    func testStaleChoiceCannotCoverLaterChangesOrAnotherSelection() async throws {
        let data = try await interrupted()
        let conflict = try data.inspect()
        let journal = try Data(contentsOf: data.store.journal)
        try data.write("# Newer external edit")
        XCTAssertThrowsError(try conflict.keepBoth(home: data.fixture.home))
        try data.write(external)
        try data.fixture.write(#"{"vaults":[],"localVaults":[]}"#, to: data.fixture.catalog)
        XCTAssertThrowsError(try conflict.keepBoth(home: data.fixture.home))
        XCTAssertEqual(try Data(contentsOf: data.store.journal), journal)
        XCTAssertEqual(try VaultUploadProtection(directory: data.directory).paths(), [])
    }

    func testCollisionDoesNotReplaceAnyBytesOrRetireTheJournal() async throws {
        let data = try await interrupted()
        let conflict = try data.inspect()
        let journal = try Data(contentsOf: data.store.journal)
        let name = "recovered-" + data.token.uuidString.lowercased() + ".md"
        let file = data.vault.root.appending(path: name)
        try Data("Other note".utf8).write(to: file)
        XCTAssertThrowsError(try conflict.keepBoth(home: data.fixture.home))
        XCTAssertEqual(try Data(contentsOf: file), Data("Other note".utf8))
        XCTAssertEqual(try VaultUploadProtection(directory: data.directory).paths(), [])
        XCTAssertEqual(try Data(contentsOf: data.store.journal), journal)
    }

    func testUnownedAndMultiFileIntentsCannotBeDismissed() async throws {
        let unowned = try await interrupted(stage: false)
        XCTAssertThrowsError(try unowned.inspect())
        let batch = try await interrupted(batch: true)
        XCTAssertThrowsError(try batch.inspect())
        XCTAssertTrue(FileManager.default.fileExists(atPath: batch.store.journal.path))
    }

    func testReplayableIntentDoesNotOfferKeepBoth() async throws {
        let data = try await interrupted()
        try data.write(original)
        XCTAssertThrowsError(try data.inspect())
        let opening = try await data.reopen()
        XCTAssertEqual(opening.files.compactMap(\.source), [draft])
    }

    func testDeletedOriginalStaysDeleted() async throws {
        let data = try await interrupted()
        try FileManager.default.removeItem(at: data.vault.root.appending(path: path))
        try data.inspect().keepBoth(home: data.fixture.home)
        let snapshot = try await data.reopen()
        XCTAssertEqual(snapshot.files.compactMap(\.source), [draft])
        XCTAssertNotEqual(snapshot.files.first?.path, path)
    }

    func testUnrelatedTransferIsNotConsumed() async throws {
        let data = try await interrupted()
        try await data.fixture.disk.deferWrite(path: "Other.md", original: original, text: draft, session: UUID())
        let transfer = data.directory.appending(path: "sync-draft.json")
        let saved = try Data(contentsOf: transfer)
        XCTAssertThrowsError(try data.inspect())
        XCTAssertEqual(try Data(contentsOf: transfer), saved)
        XCTAssertTrue(FileManager.default.fileExists(atPath: data.store.journal.path))
    }

    func testBothRecoveredPathsStayPendingAndPrivateInGitVault() async throws {
        let data = try await interrupted(remote: true)
        let disk = VaultDisk(root: data.vault.root, home: data.fixture.home)
        try await disk.deferWrite(path: path, original: original, text: "# Early", session: UUID())
        await expectVaultError { _ = try await data.fixture.store.start() }
        try data.inspect().keepBoth(home: data.fixture.home)
        let snapshot = try await data.reopen()
        let protected = Set(snapshot.files.map(\.path)).subtracting([path])
        XCTAssertEqual(protected.count, 2)
        XCTAssertEqual(try VaultUploadProtection(directory: data.directory).paths(), protected)
        let next = data.fixture.store
        _ = try await next.start()
        let replayed = await next.recoveredPaths(for: data.vault)
        XCTAssertEqual(replayed.paths, protected)
    }

    func testExternalEditOfRescuedTransferKeepsBothPendingRecords() async throws {
        let data = try await interrupted()
        let session = UUID()
        try await data.fixture.disk.deferWrite(path: path, original: original, text: "# Early", session: session)
        let transfer = data.directory.appending(path: "sync-draft.json")
        let saved = try Data(contentsOf: transfer)
        let conflict = try data.inspect()
        let name = "recovered-" + session.uuidString.lowercased() + ".md"
        let file = data.vault.root.appending(path: name)
        XCTAssertThrowsError(try conflict.keepBoth(home: data.fixture.home) {
            try Data("Changed elsewhere".utf8).write(to: file)
        })
        XCTAssertEqual(try Data(contentsOf: file), Data("Changed elsewhere".utf8))
        XCTAssertEqual(try Data(contentsOf: transfer), saved)
        XCTAssertTrue(FileManager.default.fileExists(atPath: data.store.journal.path))
    }

    func testRecoveryEventHasNoNoteOrVaultData() {
        XCTAssertEqual(TelemetryEvent.startupKeepBoth.name, "mobile_vault_startup_keep_both_requested")
        XCTAssertTrue(TelemetryEvent.startupKeepBoth.values.isEmpty)
    }

    private struct Sample {
        let fixture: VaultStorageFixture
        let vault: Vault
        let store: WorkspaceTextRecovery
        let directory: URL
        let token: UUID
        let path: String

        func inspect() throws -> StartupDraftConflict {
            try StartupDraftConflict.read(vault: vault, home: fixture.home)
        }

        func write(_ value: String) throws {
            try Data(value.utf8).write(to: vault.root.appending(path: path))
        }

        func reopen() async throws -> VaultSnapshot {
            _ = try await fixture.store.start()
            return try await VaultOpening.read(vault, home: fixture.home).snapshot
        }
    }

    private func seed(_ fixture: VaultStorageFixture, remote: Bool) throws {
        if remote {
            try fixture.write("ref: refs/heads/main\n", to: "Documents/Git Vaults/desk/.git/HEAD")
            try fixture.write(original, to: "Documents/Git Vaults/desk/" + path)
            let repository = #"{"id":"desk","label":"Desk","repositoryUrl":"https://github.com/x/y"}"#
            try fixture.write(#"{"vaults":[\#(repository)],"activeId":"desk","localVaults":[]}"#, to: fixture.catalog)
            return
        }
        let record = #"{"id":"desk","label":"Desk","directory":"Local Vaults/desk"}"#
        try fixture.write(#"{"vaults":[],"activeLocalId":"desk","localVaults":[\#(record)]}"#, to: fixture.catalog)
        try fixture.write(original, to: "Documents/Local Vaults/desk/" + path)
    }

    private func interrupted(stage: Bool = true, batch: Bool = false, remote: Bool = false) async throws -> Sample {
        let fixture = try VaultStorageFixture(self)
        try seed(fixture, remote: remote)
        let catalog = try await fixture.store.start()
        let vault = try XCTUnwrap(catalog.active)
        var store = try managedWorkspaceText(vault.root.absoluteString, home: fixture.home)
        let directory = try VaultOperationHistory.location(root: vault.root, home: fixture.home)
        let settings = VaultListStore(home: fixture.home, root: vault.root)
        let history = try VaultOperationHistory(store: store, directory: directory, settings: settings) { _ in }
        let write = DraftWrite(path: path, content: draft, expected: original)
        if stage { try history.stageDraft(write) }
        store.afterStage = { if $0 == .published { throw CocoaError(.fileWriteOutOfSpace) } }
        var changes = [WorkspaceTextChange(path: path, content: draft)]
        if batch { changes.append(WorkspaceTextChange(path: "Other.md", content: "Other")) }
        XCTAssertThrowsError(try store.writeBatch(changes, identifier: write.token.uuidString))
        let sample = Sample(fixture: fixture, vault: vault, store: store, directory: directory,
                            token: write.token, path: path)
        try sample.write(external)
        return sample
    }
}
