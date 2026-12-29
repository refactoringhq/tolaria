#if os(macOS)
import XCTest
@testable import TolariaGit

final class CopyImpactTests: XCTestCase {
    func testOfflineReviewDistinguishesEditsCommitsAndIgnoredFiles() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try vault.changeRemote("private.txt\n", path: ".gitignore")
        try await vault.clone()
        let initial = try await vault.client.removalImpact(at: vault.root)
        XCTAssertFalse(initial.modified)
        XCTAssertFalse(initial.unpublished)
        XCTAssertFalse(initial.privateFiles)
        try vault.save("Private", at: vault.root.appending(path: "private.txt"))
        try vault.save("Work")
        let dirty = try await vault.client.removalImpact(at: vault.root)
        XCTAssertTrue(dirty.modified)
        XCTAssertTrue(dirty.privateFiles)
        _ = try await vault.commit()
        let committed = try await vault.client.removalImpact(at: vault.root)
        XCTAssertTrue(committed.unpublished)
        XCTAssertFalse(committed.modified)
        XCTAssertTrue(committed.privateFiles)
        _ = try await vault.sync()
        let synced = try await vault.client.removalImpact(at: vault.root)
        XCTAssertFalse(synced.unpublished)
        XCTAssertFalse(synced.modified)
        XCTAssertTrue(synced.privateFiles)
    }

    func testEmptyRemoteFirstPushCreatesTrackingRefForRemovalReview() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        let empty = vault.base.appending(path: "empty.git")
        try vault.run(["init", "--bare", "-b", "main", empty.path])
        let client = GitClient(localRemote: empty)
        try await client.clone(remote: empty, to: vault.root)
        try vault.save("First note")
        _ = try await client.commit(at: vault.root, message: "Initial note", author: vault.author)
        _ = try await client.sync(at: vault.root, remote: empty, author: vault.author)
        let impact = try await client.removalImpact(at: vault.root)
        XCTAssertFalse(impact.unpublished)
        XCTAssertFalse(impact.modified)
    }
}
#endif
