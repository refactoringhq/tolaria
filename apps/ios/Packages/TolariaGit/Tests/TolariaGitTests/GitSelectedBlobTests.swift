#if os(macOS)
import XCTest
@testable import TolariaGit

final class GitSelectedBlobTests: XCTestCase {
    func testBytesReplacedAfterApprovalCannotReachTheObjectDatabase() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("Reviewed")
        let review = try await vault.client.commitReview(at: vault.root)
        let file = try XCTUnwrap(review.files.first)
        let index = try vault.indexBytes()
        try vault.save("Unapproved")
        let changed = try vault.git("hash-object", "Note.md")
        do {
            try await vault.client.perform {
                let repository = try GitRepository(root: vault.root, readOnly: true)
                _ = try GitSelectedBlob(file, in: repository)
            }
            XCTFail("Accepted different bytes")
        } catch GitFailure.staleReview {}
        let stored = try vault.git("cat-file", "--batch-all-objects", "--batch-check=%(objectname)")
        XCTAssertFalse(stored.contains(changed))
        XCTAssertEqual(try vault.indexBytes(), index)
    }

    func testGitFiltersAndEmptyFilesAreStagedFromVerifiedBuffers() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try vault.changeRemote("*.md text eol=lf\n", path: ".gitattributes")
        try await vault.clone()
        try vault.save("One\r\nTwo\r\n")
        try vault.save("", at: vault.root.appending(path: "Empty.md"))
        let review = try await vault.client.commitReview(at: vault.root)
        let selection = try review.selection(paths: ["Empty.md", "Note.md"])
        _ = try await vault.submit(selection)
        XCTAssertEqual(try vault.git("show", "HEAD:Note.md"), "One\nTwo")
        XCTAssertEqual(try vault.git("show", "HEAD:Empty.md"), "")
        XCTAssertEqual(try vault.read(), "One\r\nTwo\r\n")
    }
}
#endif
