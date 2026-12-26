import XCTest
@testable import TolariaCore

final class CloneRegistrationTests: XCTestCase {
    let remote = "https://github.com/tolaria-example/sample"

    func testRetryAfterFailedCatalogWriteReusesOnlyVerifiedCompleteCheckout() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        _ = try await fixture.store.start()
        let managed = ManagedVaults(home: fixture.home)
        let primary = fixture.home.appending(path: fixture.catalog)
        let original = try Data(contentsOf: primary)
        let marker = "Retained offline text"
        do {
            _ = try await managed.clone(remote) { _, root in
                try FileManager.default.createDirectory(at: root.appending(path: ".git"),
                                                        withIntermediateDirectories: true)
                try Data(marker.utf8).write(to: root.appending(path: "notes.md"))
                try FileManager.default.removeItem(at: primary)
                try FileManager.default.createDirectory(at: primary, withIntermediateDirectories: false)
            }
            XCTFail("Published to an unwritable catalog")
        } catch {}
        try FileManager.default.removeItem(at: primary)
        try original.write(to: primary)
        let relaunched = ManagedVaults(home: fixture.home)
        let reopened = try await relaunched.clone(remote) { _, _ in
            XCTFail("Repeated a completed download")
            throw GitHubError.network
        }
        XCTAssertTrue(reopened.recovered)
        let current = try XCTUnwrap(reopened.library.active)
        XCTAssertEqual(current.repositoryURL?.absoluteString, remote + ".git")
        XCTAssertEqual(try Data(contentsOf: current.root.appending(path: "notes.md")), Data(marker.utf8))
        XCTAssertEqual(reopened.library.vaults.count, 2)
        _ = try await relaunched.forget(current)
        let fresh = try await relaunched.clone(remote) { _, root in
            try FileManager.default.createDirectory(at: root.appending(path: ".git"),
                                                    withIntermediateDirectories: true)
        }
        XCTAssertNotEqual(fresh.library.active?.id, current.id)
    }

    func testRetryAfterTheUnregisteredCopyWasRemovedDownloadsANewCheckout() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        _ = try await fixture.store.start()
        let url = try GitHubRepository.normalizedURL(remote)
        let record = VaultRecord(id: "vault-missing", label: "Sample", repositoryUrl: url.absoluteString)
        let missing = try record.resolve(home: fixture.home, git: true)
        try FileManager.default.createDirectory(at: missing.root.appending(path: ".git"),
                                                withIntermediateDirectories: true)
        try CloneRegistration(home: fixture.home, remote: url).record(record)
        try FileManager.default.removeItem(at: missing.root)
        let reopened = try await ManagedVaults(home: fixture.home).clone(remote) { _, root in
            try FileManager.default.createDirectory(at: root.appending(path: ".git"),
                                                    withIntermediateDirectories: true)
        }
        XCTAssertFalse(reopened.recovered)
        let current = try XCTUnwrap(reopened.library.active)
        XCTAssertNotEqual(current.id, record.id)
        XCTAssertTrue(FileManager.default.fileExists(atPath: current.root.appending(path: ".git").path))
    }

    func testChangedRemoteConfigurationCannotBeReused() throws {
        let fixture = try VaultStorageFixture(self)
        let url = try GitHubRepository.normalizedURL(remote)
        let registration = CloneRegistration(home: fixture.home, remote: url)
        let record = VaultRecord(id: "vault-review", label: "Sample", repositoryUrl: url.absoluteString)
        let vault = try record.resolve(home: fixture.home, git: true)
        let git = vault.root.appending(path: ".git")
        try FileManager.default.createDirectory(at: git, withIntermediateDirectories: true)
        let configuration = git.appending(path: "config")
        try Data("Original remote".utf8).write(to: configuration)
        try registration.record(record)
        try Data("Different remote".utf8).write(to: configuration)
        XCTAssertThrowsError(try registration.recall())
        XCTAssertEqual(try Data(contentsOf: configuration), Data("Different remote".utf8))
    }

    func testFailedCheckoutDoesNotResurfaceAsACompleteCopy() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        _ = try await fixture.store.start()
        let managed = ManagedVaults(home: fixture.home)
        do {
            _ = try await managed.clone(remote) { _, root in
                try FileManager.default.createDirectory(at: root.appending(path: ".git"),
                                                        withIntermediateDirectories: true)
                throw GitHubError.network
            }
            XCTFail("Published an incomplete checkout")
        } catch GitHubError.network {}
        let fresh = try await managed.clone(remote) { _, root in
            try FileManager.default.createDirectory(at: root.appending(path: ".git"),
                                                    withIntermediateDirectories: true)
            try Data().write(to: root.appending(path: "ready"))
        }
        let current = try XCTUnwrap(fresh.library.active)
        XCTAssertTrue(FileManager.default.fileExists(atPath: current.root.appending(path: "ready").path))
    }
}
