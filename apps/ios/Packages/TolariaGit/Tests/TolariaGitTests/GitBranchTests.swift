#if os(macOS)
import XCTest
@testable import TolariaGit

final class GitBranchTests: XCTestCase {
    func testCanCreateFirstCommitInEmptyRemote() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        let empty = vault.base.appending(path: "empty.git")
        try vault.run(["init", "--bare", "-b", "main", empty.path])
        let client = GitClient(localRemote: empty)
        try await client.clone(remote: empty, to: vault.root)
        let result = try await client.sync(at: vault.root, remote: empty, author: vault.author)
        XCTAssertEqual(result, .unchanged)
        try vault.save("First")
        let commit = try await client.commit(at: vault.root, message: "Initial note", author: vault.author)
        let pushed = try await client.sync(at: vault.root, remote: empty, author: vault.author)
        XCTAssertEqual(pushed, .pushed)
        XCTAssertEqual(try vault.run(["rev-list", "--all"], in: empty), commit)
    }

    func testRenamedRemoteBranchIsNotSilentlyRecreated() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.run(["branch", "-m", "main", "renamed"], in: vault.origin)
        try vault.save("Local")
        _ = try await vault.commit()
        do {
            _ = try await vault.sync()
            XCTFail("Pushed to a branch the remote removed")
        } catch GitFailure.remoteChanged {}
        XCTAssertEqual(try vault.run(["branch", "--format=%(refname:short)"], in: vault.origin), "renamed")
        XCTAssertEqual(try vault.read(), "Local")
    }
}
#endif
