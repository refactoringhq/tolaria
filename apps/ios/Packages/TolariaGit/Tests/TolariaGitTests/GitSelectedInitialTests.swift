#if os(macOS)
import XCTest
@testable import TolariaGit

final class GitSelectedInitialTests: XCTestCase {
    func testFreshReviewAndInitialCommitPreserveUnselectedChangesAndAllowPushAfterFinalCommit() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        let remote = vault.base.appending(path: "empty.git")
        try vault.run(["init", "--bare", "-b", "main", remote.path])
        let client = GitClient(localRemote: remote)
        try await client.clone(remote: remote, to: vault.root)
        let empty = try await client.commitReview(at: vault.root)
        XCTAssertTrue(empty.files.isEmpty)
        try vault.save("First")
        try vault.save("Later", at: vault.root.appending(path: "Later.md"))
        let review = try await client.commitReview(at: vault.root)
        let chosen = try review.selection(paths: ["Note.md"])
        let sha = try await client.commit(at: vault.root, message: "Initial", author: vault.author, selection: chosen)
        XCTAssertEqual(try vault.git("rev-list", "--parents", "HEAD"), sha)
        XCTAssertEqual(try vault.git("status", "--porcelain"), "?? Later.md")
        let remaining = try await client.commitReview(at: vault.root)
        let rest = try remaining.selection(paths: ["Later.md"])
        _ = try await client.commit(at: vault.root, message: "Second", author: vault.author, selection: rest)
        let pushed = try await client.sync(at: vault.root, remote: remote, author: vault.author)
        XCTAssertEqual(pushed, .pushed)
        XCTAssertEqual(try vault.run(["show", review.branch + ":Later.md"], in: remote), "Later")
    }

    func testMissingIndexOnAnExistingBranchFailsClosed() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("Change")
        let review = try await vault.client.commitReview(at: vault.root)
        let index = vault.root.appending(path: ".git/index")
        try FileManager.default.removeItem(at: index)
        do {
            _ = try await vault.submit(review.selection(paths: ["Note.md"]))
            XCTFail("Accepted missing index on a checked out branch")
        } catch {}
        XCTAssertFalse(FileManager.default.fileExists(atPath: index.path))
        XCTAssertEqual(try vault.git("show", "HEAD:Note.md"), "Second version")
    }
}
#endif
