#if os(macOS)
import XCTest
@testable import TolariaGit

final class GitSelectedRecoveryTests: XCTestCase {
    func testInterruptedBeforeBranchPublicationRestoresTheIndexAndAllowsFreshReview() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        let receipt = try await GitInterruptedCommit(vault)
        try receipt.interrupt()
        try await vault.client.recover(at: vault.root)
        try await vault.client.recover(at: vault.root)
        XCTAssertEqual(try vault.indexBytes(), receipt.original)
        XCTAssertEqual(try vault.git("rev-parse", "HEAD"), receipt.parent)
        XCTAssertEqual(try vault.read(), "Approved")
        let current = try await vault.client.commitReview(at: vault.root)
        XCTAssertEqual(current.files.map(\.path), ["Note.md"])
        _ = try await vault.submit(current.selection(paths: ["Note.md"]))
        XCTAssertEqual(try vault.git("show", "HEAD:Note.md"), "Approved")
    }

    func testInterruptedAfterPublicationRetainsCommitAndExternalWorkingEdits() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        let receipt = try await GitInterruptedCommit(vault)
        try receipt.interrupt(published: true)
        try vault.save("Subsequent change")
        try await vault.client.recover(at: vault.root)
        XCTAssertEqual(try vault.indexBytes(), receipt.candidate)
        XCTAssertEqual(try vault.git("rev-parse", "HEAD"), receipt.target)
        XCTAssertEqual(try vault.git("show", "HEAD:Note.md"), "Approved")
        XCTAssertEqual(try vault.read(), "Subsequent change")
        let current = try await vault.client.commitReview(at: vault.root)
        _ = try await vault.submit(current.selection(paths: ["Note.md"]))
        XCTAssertEqual(try vault.git("show", "HEAD:Note.md"), "Subsequent change")
    }

    func testReplacedLockEvenWithIdenticalBytesCannotAuthorizeRecoveryOrBeRemoved() async throws {
        for name in ["index.lock", "HEAD.lock", "refs/heads/main.lock"] {
            let vault = try GitFixture()
            defer { try? vault.close() }
            let receipt = try await GitInterruptedCommit(vault)
            try receipt.interrupt()
            let lock = receipt.metadata.appending(path: name)
            let external = try Data(contentsOf: lock)
            try external.write(to: lock, options: .atomic)
            do {
                try await vault.client.recover(at: vault.root)
                XCTFail("Recovered without the original Git locks")
            } catch {}
            XCTAssertEqual(try Data(contentsOf: lock), external)
            XCTAssertEqual(try vault.indexBytes(), receipt.candidate)
            XCTAssertEqual(try vault.git("rev-parse", "HEAD"), receipt.parent)
        }
    }

    func testReplacedIndexAndCorruptJournalFailClosed() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        let receipt = try await GitInterruptedCommit(vault)
        try receipt.interrupt()
        try receipt.candidate.write(to: receipt.metadata.appending(path: "index"), options: .atomic)
        do {
            try await vault.client.recover(at: vault.root)
            XCTFail("Reverted an externally replaced index")
        } catch {}
        XCTAssertEqual(try vault.indexBytes(), receipt.candidate)
        try Data("bad".utf8).write(to: receipt.metadata.appending(path: "tolaria-selected-commit.json"),
                                   options: .atomic)
        do {
            try await vault.client.recover(at: vault.root)
            XCTFail("Opened a corrupt journal")
        } catch {}
        XCTAssertEqual(try vault.indexBytes(), receipt.candidate)
        XCTAssertEqual(try vault.git("rev-parse", "HEAD"), receipt.parent)
    }

    func testLiveWriterCannotBeRecoveredOrPreviewedByASecondClient() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        let receipt = try await GitInterruptedCommit(vault)
        let lease = try receipt.install()
        defer { withExtendedLifetime(lease) {} }
        do {
            try await GitClient().recover(at: vault.root)
            XCTFail("Recovered a live transaction")
        } catch {}
        do {
            _ = try await GitClient().commitReview(at: vault.root)
            XCTFail("Reviewed a live transaction")
        } catch {}
        XCTAssertEqual(try vault.indexBytes(), receipt.candidate)
    }
}

private struct GitInterruptedCommit {
    let metadata: URL
    let review: GitCommitReview
    let target: String
    let parent: String
    let candidate: Data
    let original: Data

    init(_ vault: GitFixture) async throws {
        try await vault.clone()
        metadata = vault.root.appending(path: ".git")
        try vault.save("Approved")
        parent = try vault.git("rev-parse", "HEAD")
        try vault.git("add", "Note.md")
        let tree = try vault.git("write-tree")
        target = try vault.git("-c", "user.name=Writer", "-c", "user.email=writer@example.invalid",
                               "commit-tree", tree, "-p", parent, "-m", "Approved")
        candidate = try vault.indexBytes()
        try vault.git("reset", "--mixed", "HEAD")
        original = try vault.indexBytes()
        review = try await vault.client.commitReview(at: vault.root)
    }

    func install() throws -> GitSelectedLease {
        let lease = try GitSelectedLease.begin(review, target: target, index: candidate)
        try lease.acquire()
        try Data().write(to: metadata.appending(path: "refs/heads/main.lock"), options: .withoutOverwriting)
        try lease.witnessBranch()
        try lease.install()
        return lease
    }

    func interrupt(published: Bool = false) throws {
        let lease = try install()
        defer { withExtendedLifetime(lease) {} }
        if published {
            try Data((target + "\n").utf8).write(to: metadata.appending(path: "refs/heads/main"), options: .atomic)
            try FileManager.default.removeItem(at: metadata.appending(path: "refs/heads/main.lock"))
        }
    }
}
#endif
