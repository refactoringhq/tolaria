import XCTest
@testable import TolariaCore

final class LocalVaultInstallationTests: XCTestCase {
    func testCancelledPublicationRestoresThePreviousVaultAndPreservesCancellation() async throws {
        let attempt = try await Attempt(self)
        XCTAssertThrowsError(try attempt.install {
            XCTAssertTrue(FileManager.default.fileExists(atPath: attempt.cache.path))
            XCTAssertTrue(FileManager.default.fileExists(atPath: attempt.bookmark.path))
            throw CancellationError()
        }) { XCTAssertTrue($0 is CancellationError) }
        XCTAssertFalse(FileManager.default.fileExists(atPath: attempt.cache.path))
        XCTAssertFalse(FileManager.default.fileExists(atPath: attempt.bookmark.path))
        let temporary = attempt.fixture.home.appending(path: "tmp")
        XCTAssertTrue(try FileManager.default.contentsOfDirectory(atPath: temporary.path).isEmpty)
        let reopened = try await attempt.fixture.store.start()
        XCTAssertEqual(reopened.active?.id, "getting-started")
        XCTAssertEqual(try attempt.text(at: attempt.source), "Original")
    }

    func testExistingBookmarkAtTheDestinationRemainsUntouched() async throws {
        let attempt = try await Attempt(self)
        let parent = attempt.bookmark.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: parent, withIntermediateDirectories: true)
        let previous = Data("Prior bookmark".utf8)
        try previous.write(to: attempt.bookmark)
        XCTAssertThrowsError(try attempt.install { XCTFail("Published over a bookmark") })
        XCTAssertEqual(try Data(contentsOf: attempt.bookmark), previous)
        XCTAssertFalse(FileManager.default.fileExists(atPath: attempt.cache.path))
    }

    func testBookmarkCannotEscapeThroughASymbolicLinkInApplicationSupport() async throws {
        let attempt = try await Attempt(self)
        let parent = attempt.bookmark.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: parent.deletingLastPathComponent(),
                                                withIntermediateDirectories: true)
        try FileManager.default.createSymbolicLink(at: parent, withDestinationURL: attempt.source)
        XCTAssertThrowsError(try attempt.install { XCTFail("Published through a link") })
        let names = try FileManager.default.contentsOfDirectory(atPath: attempt.source.path)
        XCTAssertEqual(names, ["Trip.md"])
        XCTAssertFalse(FileManager.default.fileExists(atPath: attempt.cache.path))
    }

    func testFailedRegistrationCannotEraseAWorkingCopyChangedAfterInstallation() async throws {
        let attempt = try await Attempt(self)
        XCTAssertThrowsError(try attempt.install {
            try Data("My changes".utf8).write(to: attempt.cache.appending(path: "Trip.md"))
            throw CocoaError(.fileWriteOutOfSpace)
        })
        try attempt.verifyPreserved(text: "My changes")
    }

    func testReplacementWithIdenticalContentsDoesNotBelongToRollback() async throws {
        let attempt = try await Attempt(self)
        let retained = attempt.fixture.home.appending(path: "Moved")
        XCTAssertThrowsError(try attempt.install {
            try FileManager.default.moveItem(at: attempt.cache, to: retained)
            try FileManager.default.copyItem(at: retained, to: attempt.cache)
            throw CocoaError(.fileWriteOutOfSpace)
        })
        try attempt.verifyPreserved(text: "Original")
    }

    func testChangedBookmarkKeepsTheWholePair() async throws {
        let attempt = try await Attempt(self)
        let replacement = Data("Different bookmark".utf8)
        XCTAssertThrowsError(try attempt.install {
            try replacement.write(to: attempt.bookmark)
            throw CocoaError(.fileWriteUnknown)
        })
        try attempt.verifyPreserved(text: "Original")
        XCTAssertEqual(try Data(contentsOf: attempt.bookmark), replacement)
    }

    func testCollisionKeepsTheExistingDirectoryAndDoesNotAttachABookmark() async throws {
        let attempt = try await Attempt(self)
        try FileManager.default.copyItem(at: attempt.source, to: attempt.cache)
        XCTAssertThrowsError(try attempt.install { XCTFail("Published a collision") })
        XCTAssertFalse(FileManager.default.fileExists(atPath: attempt.bookmark.path))
        XCTAssertEqual(try attempt.text(at: attempt.cache), "Original")
    }

    func testACommittedPrimarySurvivesAFailureAfterTheCommitPoint() async throws {
        let attempt = try await Attempt(self)
        try attempt.install {
            var catalog = try XCTUnwrap(attempt.config.read())
            catalog.appendLocal(attempt.record)
            try attempt.config.publish(catalog)
            throw CocoaError(.fileWriteUnknown)
        }
        let restored = try await attempt.fixture.store.start()
        XCTAssertEqual(restored.active?.id, attempt.record.id)
        try attempt.verifyPreserved(text: "Original")
    }

    func testInvalidPrimaryCannotAuthorizeDeletionEvenWithAReadableBackup() async throws {
        let attempt = try await Attempt(self)
        XCTAssertThrowsError(try attempt.install {
            let catalog = try XCTUnwrap(attempt.config.read())
            try attempt.config.publish(catalog)
            try attempt.fixture.write("unreadable", to: attempt.fixture.catalog)
            throw CocoaError(.fileWriteUnknown)
        })
        try attempt.verifyPreserved(text: "Original")
    }

    func testCreatingLocalVaultAfterBackupRecoveryStillRollsBackOnPublishFailure() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        _ = try await fixture.store.start()
        let config = VaultCatalogFile(home: fixture.home)
        try config.publish(try XCTUnwrap(config.read()))
        let primary = try config.location("git-vaults.json")
        let backup = try config.location("git-vaults.json.backup")
        let backupBytes = try Data(contentsOf: backup)
        try FileManager.default.removeItem(at: primary)
        let blocked = try config.location("git-vaults.json.pending")
        try FileManager.default.createDirectory(at: blocked, withIntermediateDirectories: false)
        await expectVaultError { _ = try await fixture.store.create(name: "Blocked") }
        let vaultsDir = fixture.home.appending(path: "Documents/Local Vaults")
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: vaultsDir.path), ["getting-started"])
        XCTAssertEqual(try Data(contentsOf: backup), backupBytes)
        try FileManager.default.removeItem(at: blocked)
        let created = try await fixture.store.create(name: "Recovered")
        XCTAssertEqual(created.active?.label, "Recovered")
        XCTAssertTrue(FileManager.default.fileExists(atPath: primary.path))
    }
}

private struct Attempt {
    let fixture: VaultStorageFixture
    let record = VaultRecord(id: "local-aaaa", label: "Trip", directory: "Local Vaults/local-aaaa")
    let config: VaultCatalogFile
    let installation: LocalVaultInstallation
    let bookmark: URL
    let cache: URL
    var source: URL { fixture.home.appending(path: "Provider") }

    init(_ test: XCTestCase) async throws {
        fixture = try VaultStorageFixture(test)
        try fixture.seed()
        _ = try await fixture.store.start()
        try fixture.write("Original", to: "Provider/Trip.md")
        config = VaultCatalogFile(home: fixture.home)
        let vault = try record.resolve(home: fixture.home, git: false)
        installation = LocalVaultInstallation(config: config, vault: vault)
        cache = vault.root
        bookmark = try LinkedWorkspaceStore(home: fixture.home).session(cache.absoluteString).stateFile
    }

    func install(publish: () throws -> Void) throws {
        try workspaceMutationLock.withLock {
            try installation.install(from: source, publish: publish)
        }
    }

    func text(at root: URL) throws -> String {
        try String(contentsOf: root.appending(path: "Trip.md"), encoding: .utf8)
    }

    func verifyPreserved(text expected: String) throws {
        XCTAssertEqual(try text(at: source), "Original")
        XCTAssertEqual(try text(at: cache), expected)
        XCTAssertTrue(FileManager.default.fileExists(atPath: bookmark.path))
    }
}
