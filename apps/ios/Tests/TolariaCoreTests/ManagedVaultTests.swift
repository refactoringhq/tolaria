import XCTest
@testable import TolariaCore

final class ManagedVaultTests: XCTestCase {
    let remote = "https://github.com/tolaria-example/sample"

    func testCloneOnlyPublishesAfterCheckoutAndRetainsOtherVaults() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        let seeded = try await fixture.store.start()
        let management = ManagedVaults(home: fixture.home)
        let opened = try await management.clone(remote) { url, root in
            XCTAssertEqual(url.absoluteString, self.remote + ".git")
            XCTAssertFalse(FileManager.default.fileExists(atPath: root.path))
            let pending = try await fixture.store.start()
            XCTAssertEqual(pending.vaults, seeded.vaults)
            try FileManager.default.createDirectory(at: root.appendingPathComponent(".git"),
                                                    withIntermediateDirectories: true)
            _ = try await fixture.store.create(name: "Other")
        }
        XCTAssertFalse(opened.recovered)
        let current = try XCTUnwrap(opened.library.active)
        XCTAssertEqual(opened.library.vaults.map(\.label), ["Getting Started", "Other", "sample"])
        XCTAssertTrue(current.id.hasPrefix("vault-"))
        XCTAssertEqual(current.repositoryURL?.absoluteString, remote + ".git")
        let reopened = try await fixture.store.start()
        XCTAssertEqual(reopened.active, current)
    }

    func testMissingMetadataOrFailedCloneNeverPublished() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        let seeded = try await fixture.store.start()
        let management = ManagedVaults(home: fixture.home)
        await expectVaultError {
            _ = try await management.clone(self.remote) { _, _ in throw GitHubError.network }
        }
        await expectVaultError {
            _ = try await management.clone(self.remote) { _, root in
                try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
            }
        }
        let reopened = try await fixture.store.start()
        XCTAssertEqual(reopened.vaults, seeded.vaults)
        XCTAssertEqual(reopened.active, seeded.active)
    }

    func testAliasAndForgetLeaveVaultContentsInPlace() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        let seeded = try await fixture.store.start()
        let original = try XCTUnwrap(seeded.active)
        let management = ManagedVaults(home: fixture.home)
        let renamed = try await management.alias("My Desk", for: original)
        XCTAssertEqual(renamed.active?.alias, "my-desk")
        let duplicate = try await fixture.store.create(name: "Another")
        let other = try XCTUnwrap(duplicate.active)
        await expectVaultError { _ = try await management.alias("my-desk", for: other) }
        let removed = try await management.forget(original)
        XCTAssertEqual(removed.vaults, [other])
        XCTAssertEqual(removed.active, other)
        let body = try String(contentsOf: original.root.appendingPathComponent("Notes/Home.md"), encoding: .utf8)
        XCTAssertEqual(body, "# Welcome")
        let empty = try await management.forget(other)
        XCTAssertNil(empty.active)
        XCTAssertTrue(empty.vaults.isEmpty)
    }
}
