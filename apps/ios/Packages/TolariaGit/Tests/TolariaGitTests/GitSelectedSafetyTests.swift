#if os(macOS)
import XCTest
@testable import TolariaGit

final class GitSelectedSafetyTests: XCTestCase {
    func testIndexAndReferenceLocksAreRespectedWithoutLeavingStagedWork() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("Ready")
        let review = try await vault.client.commitReview(at: vault.root)
        let chosen = try review.selection(paths: ["Note.md"])
        let head = try vault.git("rev-parse", "HEAD")
        let index = try vault.indexBytes()
        for path in ["index.lock", "HEAD.lock", "refs/heads/main.lock"] {
            let lock = vault.root.appending(path: ".git/" + path)
            try vault.save("External lock", at: lock)
            do {
                _ = try await vault.submit(chosen)
                XCTFail("Published despite a lock")
            } catch {}
            XCTAssertEqual(try Data(contentsOf: lock), Data("External lock".utf8))
            XCTAssertEqual(try vault.indexBytes(), index)
            XCTAssertEqual(try vault.git("rev-parse", "HEAD"), head)
            try FileManager.default.removeItem(at: lock)
        }
        let sha = try await vault.submit(chosen)
        XCTAssertNotEqual(head, sha)
        XCTAssertEqual(try vault.git("diff", "--cached"), "")
    }

    func testAChangeToAnUnselectedFileOrTheReviewedParentRequiresARefresh() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("Ready")
        try vault.save("Other", at: vault.root.appending(path: "Other.md"))
        let review = try await vault.client.commitReview(at: vault.root)
        let chosen = try review.selection(paths: ["Note.md"])
        try vault.save("Newer", at: vault.root.appending(path: "Other.md"))
        try await vault.reject(chosen)
        try vault.save("Other", at: vault.root.appending(path: "Other.md"))
        try vault.git("-c", "user.name=Writer", "-c", "user.email=writer@example.invalid",
                      "commit", "--allow-empty", "-m", "New parent")
        try await vault.reject(chosen)
        XCTAssertEqual(try vault.git("show", "HEAD:Note.md"), "Second version")
        XCTAssertEqual(try vault.git("diff", "--cached"), "")
    }

    func testStalePreviewIsRefusedAndBinaryEmptyAndLargeInputsAreBounded() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save(String(repeating: "a", count: 32_001))
        try vault.save("", at: vault.root.appending(path: "Empty.md"))
        try vault.save("A\u{0}B", at: vault.root.appending(path: "Data.bin"))
        let review = try await vault.client.commitReview(at: vault.root)
        let index = try vault.indexBytes()
        let files = Dictionary(uniqueKeysWithValues: review.files.map { ($0.path, $0) })
        let note = try XCTUnwrap(files["Note.md"])
        let large = try await vault.client.commitPreview(at: vault.root, review: review, file: note)
        XCTAssertNil(large.after)
        let blank = try XCTUnwrap(files["Empty.md"])
        let empty = try await vault.client.commitPreview(at: vault.root, review: review, file: blank)
        XCTAssertEqual(empty.before, .deleted)
        XCTAssertEqual(empty.after, .text("", truncated: false))
        let file = try XCTUnwrap(files["Data.bin"])
        let binary = try await vault.client.commitPreview(at: vault.root, review: review, file: file)
        XCTAssertEqual(binary.after, .binary)
        try vault.save("Changed")
        do {
            _ = try await vault.client.commitPreview(at: vault.root, review: review, file: note)
            XCTFail("A different revision was previewed")
        } catch GitFailure.staleReview {}
        XCTAssertEqual(try vault.indexBytes(), index)
    }

    func testSkippedPathsAndLinksCannotBeIncludedEvenWhenTheWorktreeAppearsClean() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.git("update-index", "--skip-worktree", "Note.md")
        try vault.save("Hidden edit")
        do {
            _ = try await vault.client.commitReview(at: vault.root)
            XCTFail("Accepted an uninspectable index")
        } catch GitFailure.dirty {}
        try vault.git("update-index", "--no-skip-worktree", "Note.md")
        try FileManager.default.createSymbolicLink(at: vault.root.appending(path: "Link.md"),
                                                  withDestinationURL: vault.other.appending(path: "Note.md"))
        do {
            _ = try await vault.client.commitReview(at: vault.root)
            XCTFail("Followed a symlink")
        } catch GitFailure.unsafeRepository {}
        XCTAssertEqual(try vault.read(), "Hidden edit")
    }
}
#endif
