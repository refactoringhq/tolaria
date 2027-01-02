#if os(macOS)
import XCTest
@testable import TolariaGit

final class GitSelectedCommitTests: XCTestCase {
    func testCommitUsesExactPathsLeavesOtherEditsOnDiskAndShowsCurrentDiff() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("Revision")
        try vault.save("Private", at: vault.root.appending(path: "Plan.md"))
        try vault.save("Literal", at: vault.root.appending(path: "[P]lan.md"))
        let review = try await vault.client.commitReview(at: vault.root)
        XCTAssertEqual(review.branch, "main")
        XCTAssertEqual(Set(review.files.map(\.path)), ["Note.md", "Plan.md", "[P]lan.md"])
        let file = try XCTUnwrap(review.files.first { $0.path == "Note.md" })
        let preview = try await vault.client.commitPreview(at: vault.root, review: review, file: file)
        XCTAssertEqual(preview.before, .text("Second version", truncated: false))
        XCTAssertEqual(preview.after, .text("Revision", truncated: false))
        let selection = try review.selection(paths: ["[P]lan.md", "Note.md"])
        XCTAssertFalse(selection.isComplete)
        let sha = try await vault.submit(selection, protecting: ["Plan.md"])
        XCTAssertEqual(try vault.git("rev-parse", "HEAD"), sha)
        XCTAssertEqual(try vault.git("show", "HEAD:Note.md"), "Revision")
        XCTAssertEqual(try vault.git("show", "HEAD:[P]lan.md"), "Literal")
        XCTAssertEqual(try vault.git("status", "--porcelain"), "?? Plan.md")
        XCTAssertEqual(try vault.read("Plan.md"), "Private")
        let remaining = try await vault.client.commitReview(at: vault.root)
        XCTAssertEqual(remaining.files.map(\.path), ["Plan.md"])
    }

    func testDeletedIgnoredAndExecutableFiles() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try vault.changeRemote("*.tmp", path: ".gitignore")
        try vault.changeRemote("Script", path: "Script.sh")
        try vault.run(["update-index", "--chmod=+x", "Script.sh"])
        try vault.run(["commit", "-m", "Script mode"])
        try vault.run(["push", "origin", "main"])
        try await vault.clone()
        try vault.save("Ignored", at: vault.root.appending(path: "draft.tmp"))
        try vault.save("Updated", at: vault.root.appending(path: "Script.sh"))
        try FileManager.default.removeItem(at: vault.root.appending(path: "Note.md"))
        let review = try await vault.client.commitReview(at: vault.root)
        XCTAssertEqual(review.files.map(\.path), ["Note.md", "Script.sh"])
        let file = try XCTUnwrap(review.files.first)
        XCTAssertEqual(file.kind, .deleted)
        let preview = try await vault.client.commitPreview(at: vault.root, review: review, file: file)
        XCTAssertEqual(preview.after, .deleted)
        let selection = try review.selection(paths: ["Note.md", "Script.sh"])
        XCTAssertTrue(selection.isComplete)
        _ = try await vault.submit(selection)
        XCTAssertEqual(try vault.git("ls-tree", "HEAD", "Note.md"), "")
        XCTAssertTrue(try vault.git("ls-tree", "HEAD", "Script.sh").hasPrefix("100755 "))
        XCTAssertEqual(try vault.read("draft.tmp"), "Ignored")
        let clean = try await vault.client.commitReview(at: vault.root)
        XCTAssertTrue(clean.files.isEmpty)
    }

    func testRejectsStaleBytesBranchAndSelectionWithoutUpdatingTheIndex() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("Original review")
        let review = try await vault.client.commitReview(at: vault.root)
        XCTAssertThrowsError(try review.selection(paths: []))
        XCTAssertThrowsError(try review.selection(paths: ["Note.md", "Other.md"]))
        let selection = try review.selection(paths: ["Note.md"])
        let before = try vault.git("rev-parse", "HEAD")
        try vault.save("External change")
        try await vault.reject(selection)
        try vault.save("Original review")
        try vault.git("checkout", "-b", "another")
        try await vault.reject(selection)
        XCTAssertEqual(try vault.git("rev-parse", "HEAD"), before)
        XCTAssertEqual(try vault.git("diff", "--cached"), "")
    }

    func testLateIndexAndExistingStagedWorkAreNeverOverwrittenOrIncluded() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("Picked")
        let review = try await vault.client.commitReview(at: vault.root)
        try vault.save("Their work", at: vault.root.appending(path: "Outside.md"))
        try vault.git("add", "Outside.md")
        let before = try vault.git("rev-parse", "HEAD")
        let index = try vault.indexBytes()
        try await vault.reject(review.selection(paths: ["Note.md"]))
        do {
            _ = try await vault.client.commitReview(at: vault.root)
            XCTFail("Accepted pre-staged changes")
        } catch GitFailure.dirty {}
        XCTAssertEqual(try vault.indexBytes(), index)
        XCTAssertEqual(try vault.git("rev-parse", "HEAD"), before)
        XCTAssertEqual(try vault.git("show", ":Outside.md"), "Their work")
    }

    func testApprovalCoversOnlyTheReviewedPrivateBytesAndParent() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("First")
        try vault.save("Other", at: vault.root.appending(path: "Data.md"))
        let review = try await vault.client.commitReview(at: vault.root)
        let selected = try review.selection(paths: ["Note.md"])
        let paths: Set<String> = ["Data.md", "Note.md"]
        let index = try vault.indexBytes()
        do {
            _ = try await vault.submit(selected, protecting: paths)
            XCTFail("Skipped upload approval")
        } catch let approval as GitUploadReview {
            XCTAssertEqual(approval.paths, ["Note.md"])
            let proposed = try vault.git("hash-object", "Note.md")
            let stored = try vault.git("cat-file", "--batch-all-objects", "--batch-check=%(objectname)")
            XCTAssertFalse(stored.contains(proposed))
            XCTAssertEqual(try vault.indexBytes(), index)
            try vault.save("New")
            try await vault.reject(selected, protecting: paths, allowing: approval)
            try vault.save("First")
            _ = try await vault.submit(selected, protecting: paths, allowing: approval)
        }
        XCTAssertEqual(try vault.git("status", "--porcelain"), "?? Data.md")
    }
}

extension GitFixture {
    @discardableResult
    func git(_ arguments: String...) throws -> String {
        try run(arguments, in: root)
    }

    func indexBytes() throws -> Data {
        try Data(contentsOf: root.appending(path: ".git/index"))
    }

    func submit(
        _ selection: GitCommitSelection, protecting paths: Set<String> = [], allowing approval: GitUploadReview? = nil
    ) async throws -> String {
        try await client.commit(at: root, message: "Selected", author: author, selection: selection,
                                protecting: paths, allowing: approval)
    }

    func reject(
        _ selection: GitCommitSelection, protecting paths: Set<String> = [], allowing approval: GitUploadReview? = nil
    ) async throws {
        do {
            _ = try await submit(selection, protecting: paths, allowing: approval)
            XCTFail("Committed a stale selection")
        } catch GitFailure.staleReview {
        } catch GitFailure.dirty {}
    }
}
#endif
