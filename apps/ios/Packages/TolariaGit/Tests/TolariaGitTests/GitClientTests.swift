import XCTest
@testable import TolariaGit

final class GitClientTests: XCTestCase {
    func testRemoteAllowsOnlyExplicitGitHubHTTPSRepositories() throws {
        let good = try XCTUnwrap(URL(string: "https://github.com/acme/vault"))
        XCTAssertEqual(try GitClient.canonicalRemote(good).absoluteString, good.absoluteString + ".git")
        let invalid = [
            "http://github.com/acme/vault",
            "https://token@github.com/acme/vault",
            "https://github.com.acme.invalid/acme/vault",
            "https://github.com:443/acme/vault",
            "https://github.com/acme/vault?x=1",
            "https://github.com/acme/vault#main",
            "https://github.com/acme/vault/tree/main",
            "https://github.com/acme/%2Fvault",
            "https://github.com/acme/..",
            "file:///tmp/not-a-network-repo"
        ]
        for address in invalid {
            let url = try XCTUnwrap(URL(string: address))
            XCTAssertThrowsError(try GitClient.canonicalRemote(url))
        }
    }

    #if os(macOS)
    func testFullHistoryOfflineCommitAndNonForcePush() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        XCTAssertEqual(try vault.run(["rev-list", "--count", "HEAD"], in: vault.root), "2")
        try vault.save("New", at: vault.root.appending(path: "New.md"))
        try FileManager.default.removeItem(at: vault.root.appending(path: "Note.md"))
        let commit = try await vault.commit()
        XCTAssertEqual(try vault.run(["rev-parse", "HEAD"], in: vault.root), commit)
        XCTAssertNotEqual(try vault.run(["rev-parse", "HEAD"], in: vault.origin), commit)
        let result = try await vault.sync()
        XCTAssertEqual(result, .pushed)
        XCTAssertEqual(try vault.run(["rev-parse", "HEAD"], in: vault.origin), commit)
        XCTAssertEqual(try vault.run(["ls-tree", "--name-only", "HEAD"], in: vault.origin), "New.md")
        let next = try await vault.sync()
        XCTAssertEqual(next, .unchanged)
    }

    func testDoesNotReplaceExistingFolderOrSyncUncommittedWork() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("Uncommitted")
        do {
            try await vault.clone()
            XCTFail("Replaced a working copy")
        } catch GitFailure.destinationExists {}
        try vault.changeRemote("Remote")
        do {
            _ = try await vault.sync()
            XCTFail("Synced dirty work")
        } catch GitFailure.dirty {}
        XCTAssertEqual(try vault.read(), "Uncommitted")
        XCTAssertEqual(try vault.run(["rev-list", "--count", "origin/main"], in: vault.root), "2")
    }

    func testFastForwardThenMergeIndependentCommits() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.changeRemote("Other machine")
        let incoming = try await vault.sync()
        XCTAssertEqual(incoming, .updated)
        XCTAssertEqual(try vault.read(), "Other machine")
        try vault.save("Local")
        _ = try await vault.commit()
        try vault.changeRemote("New page", path: "Second.md")
        let merged = try await vault.sync()
        XCTAssertEqual(merged, .updated)
        XCTAssertEqual(try vault.read(), "Local")
        XCTAssertEqual(try vault.read("Second.md"), "New page")
        let parents = try vault.run(["rev-list", "--parents", "-1", "HEAD"], in: vault.origin)
        XCTAssertEqual(parents.split(separator: " ").count, 3)
    }

    func testStaleConflictChoiceRejectedThenBothPreserved() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("Phone")
        _ = try await vault.commit()
        try vault.changeRemote("Mac")
        guard case .conflicts(let first) = try await vault.sync() else { return XCTFail("Lost conflict") }
        XCTAssertEqual(first.paths, ["Note.md"])
        XCTAssertEqual(try vault.read(), "Phone")
        try vault.changeRemote("Newer Mac")
        do {
            _ = try await vault.sync(GitResolution(review: first, choices: ["Note.md": .remote]))
            XCTFail("Applied stale choice")
        } catch GitFailure.staleReview {}
        guard case .conflicts(let review) = try await vault.sync() else { return XCTFail("Lost conflict") }
        let result = try await vault.sync(GitResolution(review: review, choices: ["Note.md": .both]))
        XCTAssertEqual(result, .updated)
        XCTAssertEqual(try vault.read(), "Phone")
        XCTAssertEqual(try vault.read("Note (remote).md"), "Newer Mac")
    }
    #endif
}
