import XCTest
@testable import TolariaGit

final class GitSafetyTests: XCTestCase {
    func testCredentialIsScopedToExactOriginAndSingleRequest() throws {
        let remote = try XCTUnwrap(URL(string: "https://github.com/acme/vault.git"))
        let transport = GitTransport(remote: remote, token: "disposable")
        XCTAssertNil(transport.credential(for: "https://github.com/other/vault.git", allowed: 1))
        XCTAssertNil(transport.credential(for: remote.absoluteString, allowed: 0))
        XCTAssertEqual(transport.credential(for: remote.absoluteString, allowed: 1), "disposable")
        XCTAssertNil(transport.credential(for: remote.absoluteString, allowed: 1))
    }

    #if os(macOS)
    func testRefusesUnexpectedPushURLBeforeFetching() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.changeRemote("Remote")
        try vault.run(["remote", "set-url", "--push", "origin", vault.other.path], in: vault.root)
        do {
            _ = try await vault.sync()
            XCTFail("Accepted different destination")
        } catch GitFailure.invalidRemote {}
        XCTAssertEqual(try vault.run(["rev-list", "--count", "origin/main"], in: vault.root), "2")
    }

    func testFailedCloneRemovesOnlyOwnScratchFiles() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        let missing = vault.base.appending(path: "missing.git")
        let client = GitClient(localRemote: missing)
        let before = try FileManager.default.contentsOfDirectory(atPath: vault.base.path).sorted()
        do {
            try await client.clone(remote: missing, to: vault.root)
            XCTFail("Missing remote unexpectedly cloned")
        } catch is GitFailure {}
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: vault.base.path).sorted(), before)
    }

    func testKeepBothRespectsExistingSibling() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("Existing", at: vault.root.appending(path: "Note (remote).md"))
        try vault.save("Local")
        _ = try await vault.commit()
        try vault.changeRemote("Incoming")
        guard case .conflicts(let review) = try await vault.sync() else { return XCTFail("Missing conflict") }
        _ = try await vault.sync(GitResolution(review: review, choices: ["Note.md": .both]))
        XCTAssertEqual(try vault.read("Note (remote).md"), "Existing")
        XCTAssertEqual(try vault.read("Note (remote 2).md"), "Incoming")
    }

    func testRefusesEmptyCommitMessageAndIgnoredFileIsNeverStaged() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("private.md", at: vault.root.appending(path: ".gitignore"))
        try vault.save("Private", at: vault.root.appending(path: "private.md"))
        do {
            _ = try await vault.client.commit(at: vault.root, message: "  ", author: vault.author)
            XCTFail("Accepted empty message")
        } catch GitFailure.emptyMessage {}
        _ = try await vault.commit()
        let files = try vault.run(["ls-files"], in: vault.root)
        XCTAssertFalse(files.contains("private.md"))
        let dirty = try await vault.client.isDirty(at: vault.root)
        XCTAssertFalse(dirty)
    }
    #endif
}
