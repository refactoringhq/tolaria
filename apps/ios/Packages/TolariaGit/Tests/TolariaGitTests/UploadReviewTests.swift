#if os(macOS)
import XCTest
@testable import TolariaGit

final class UploadReviewTests: XCTestCase {
    let path = "private.jpg"

    func testRemoteRemovalOfIgnoreRuleRequiresApprovalBeforeStagingEvenAfterRetry() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try vault.changeRemote("private.jpg\n", path: ".gitignore")
        try await vault.clone()
        try vault.save("Local only", at: vault.root.appending(path: path))
        let local = try await vault.client.ignoredPaths(at: vault.root, among: [path])
        XCTAssertEqual(local, [path])
        try vault.changeRemote("# obsolete\n", path: ".gitignore")
        _ = try? await vault.sync()
        let head = try vault.run(["rev-parse", "HEAD"], in: vault.root)
        let first = try await blocked(vault, allowing: nil)
        let retry = try await blocked(vault, allowing: nil)
        XCTAssertEqual(first, retry)
        XCTAssertEqual(first.paths, [path])
        XCTAssertEqual(try vault.run(["rev-parse", "HEAD"], in: vault.root), head)
        XCTAssertEqual(try vault.run(["diff", "--cached", "--name-only"], in: vault.root), "")
        try vault.save("Different private data", at: vault.root.appending(path: path))
        let changed = try await blocked(vault, allowing: first)
        XCTAssertNotEqual(changed, first)
        _ = try await commit(vault, allowing: changed)
        _ = try await vault.sync()
        XCTAssertEqual(try vault.run(["show", "HEAD:" + path], in: vault.origin), "Different private data")
    }

    func testApprovalOfAbsentFileCannotBeConsumedByUnrelatedCommit() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        let file = vault.root.appending(path: path)
        try vault.save("Private", at: file)
        let approval = try await blocked(vault, allowing: nil)
        try FileManager.default.removeItem(at: file)
        try vault.save("Different file", at: vault.root.appending(path: "Public.md"))
        do {
            _ = try await commit(vault, allowing: approval)
            XCTFail("Accepted an approval for a file absent from this commit")
        } catch GitFailure.staleReview {}
        XCTAssertEqual(try vault.run(["diff", "--cached", "--name-only"], in: vault.root), "")
        try vault.save("Private, revised", at: file)
        let revised = try await blocked(vault, allowing: approval)
        XCTAssertNotEqual(revised, approval)
    }

    private func blocked(_ vault: GitFixture, allowing approval: GitUploadReview?) async throws -> GitUploadReview {
        do {
            _ = try await commit(vault, allowing: approval)
            XCTFail("Published previously ignored content")
            throw GitFailure.dirty
        } catch let review as GitUploadReview { return review }
    }

    private func commit(_ vault: GitFixture, allowing approval: GitUploadReview?) async throws -> String {
        try await vault.client.commit(at: vault.root, message: "Vault update", author: vault.author,
                                      protecting: [path], allowing: approval)
    }
}
#endif
