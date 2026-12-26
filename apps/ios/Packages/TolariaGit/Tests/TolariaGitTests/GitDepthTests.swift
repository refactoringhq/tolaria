#if os(macOS)
import XCTest
@testable import TolariaGit

final class GitDepthTests: XCTestCase {
    func testCloneSelectsOnlyDefaultBranch() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try vault.run(["branch", "unrelated", "HEAD~1"], in: vault.origin)
        try await vault.clone()
        let refs = try vault.run(["for-each-ref", "--format=%(refname)", "refs/remotes/origin"], in: vault.root)
        XCTAssertFalse(refs.contains("unrelated"))
        let spec = try vault.run(["config", "--get-all", "remote.origin.fetch"], in: vault.root)
        XCTAssertFalse(spec.contains("*"))
        XCTAssertTrue(spec.contains("refs/heads/main:refs/remotes/origin/main"))
    }

    func testCrissCrossWithTwoMergeBasesStopsBeforeIntegration() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.run(["checkout", "-b", "right"])
        try vault.run(["commit", "--allow-empty", "-m", "Right"])
        try vault.run(["checkout", "main"])
        try vault.run(["commit", "--allow-empty", "-m", "Left"])
        try vault.run(["branch", "left"])
        try vault.run(["merge", "--no-ff", "-m", "Both from main", "right"])
        try vault.run(["checkout", "right"])
        try vault.run(["merge", "--no-ff", "-m", "Both from right", "left"])
        try vault.run(["fetch", vault.other.path, "right"], in: vault.root)
        try vault.run(["merge", "--ff-only", "FETCH_HEAD"], in: vault.root)
        try vault.run(["push", "origin", "main"])
        let local = try vault.run(["rev-parse", "HEAD"], in: vault.root)
        let remote = try vault.run(["rev-parse", "HEAD"], in: vault.origin)
        do {
            _ = try await vault.sync()
            XCTFail("Automatically chose among multiple best merge bases")
        } catch GitFailure.unsupportedConflict {}
        XCTAssertEqual(try vault.run(["rev-parse", "HEAD"], in: vault.root), local)
        XCTAssertEqual(try vault.run(["rev-parse", "HEAD"], in: vault.origin), remote)
    }

    func testUnsupportedTransportMustNotEraseBoundaryToFetchNewTip() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try vault.run(["clone", "--depth=1", "--no-tags", vault.origin.absoluteString, vault.root.path])
        let shallow = try vault.read(".git/shallow")
        try vault.changeRemote("Remote")
        do {
            _ = try await vault.sync()
            XCTFail("A local libgit2 transfer lost the shallow boundary")
        } catch GitFailure.unsupportedConflict {}
        XCTAssertEqual(try vault.read(".git/shallow"), shallow)
        XCTAssertEqual(try vault.read(), "Second version")
    }

    func testOnlyReachableCommitBoundariesAreRequestedOnce() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try vault.run(["branch", "old", "HEAD~1"], in: vault.origin)
        try vault.run(["clone", "--depth=1", "--no-tags", vault.origin.absoluteString, vault.root.path])
        try vault.run(["fetch", "--depth=1", "origin", "old"], in: vault.root)
        try vault.changeRemote("Remote")
        try vault.run(["fetch", "--depth=1", "origin", "main"], in: vault.root)
        try await vault.client.perform {
            let repo = try GitRepository(root: vault.root)
            let local = try repo.reference("HEAD")
            let incoming = try repo.reference("refs/remotes/origin/main")
            let history = GitHistory(branch: "main", local: local, incoming: incoming)
            XCTAssertFalse(try history.hasUniqueBase(in: repo.raw))
            let first = try history.reachableBoundary(in: repo, excluding: [])
            let next = try history.reachableBoundary(in: repo, excluding: [first])
            XCTAssertEqual(Set([first, next]), Set([gitID(local), gitID(incoming)]))
            XCTAssertThrowsError(try history.reachableBoundary(in: repo, excluding: [first, next])) { error in
                XCTAssertEqual(error as? GitFailure, .unsupportedConflict)
            }
        }
    }

    func testNoOpSyncPreservesExistingShallowBoundary() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try vault.run(["clone", "--depth=1", "--no-tags", vault.origin.absoluteString, vault.root.path])
        let result = try await vault.sync()
        XCTAssertEqual(result, .unchanged)
        XCTAssertEqual(try vault.run(["rev-list", "--count", "HEAD"], in: vault.root), "1")
        XCTAssertEqual(try vault.run(["rev-parse", "--is-shallow-repository"], in: vault.root), "true")
    }
}
#endif
