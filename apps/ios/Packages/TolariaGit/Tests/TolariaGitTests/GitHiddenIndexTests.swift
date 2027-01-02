#if os(macOS)
import XCTest
@testable import TolariaGit

final class GitHiddenIndexTests: XCTestCase {
    func testSkipWorktreePreventsConfirmationAndCopyRemoval() async throws {
        try await checkHiddenEdit("skip-worktree")
    }

    func testAssumeUnchangedPreventsConfirmationAndCopyRemoval() async throws {
        try await checkHiddenEdit("assume-unchanged")
    }

    func testSkipWorktreeAddedDuringPushCannotHideTheNextRevision() async throws {
        try await checkPush("skip-worktree")
    }

    func testAssumeUnchangedAddedDuringPushCannotHideTheNextRevision() async throws {
        try await checkPush("assume-unchanged")
    }

    private func checkHiddenEdit(_ flag: String) async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        _ = try await vault.sync()
        try vault.git("update-index", "--" + flag, "Note.md")
        try vault.save("Unacknowledged")
        let index = try vault.indexBytes()
        XCTAssertEqual(try vault.git("status", "--porcelain"), "")
        do {
            _ = try await vault.client.localFiles(at: vault.root, among: [], verifyingTracked: true)
            XCTFail("Confirmed an uninspectable tracked file")
        } catch GitFailure.dirty {}
        do {
            _ = try await vault.client.removalImpact(at: vault.root)
            XCTFail("Allowed deletion of a checkout with hidden edits")
        } catch GitFailure.dirty {}
        do {
            _ = try await vault.commit()
            XCTFail("Committed without reviewing hidden edits")
        } catch GitFailure.dirty {}
        XCTAssertEqual(try vault.read(), "Unacknowledged")
        XCTAssertEqual(try vault.indexBytes(), index)
        try vault.git("update-index", "--no-" + flag, "Note.md")
        let impact = try await vault.client.removalImpact(at: vault.root)
        XCTAssertTrue(impact.modified)
        let visible = try await vault.client.commitReview(at: vault.root)
        XCTAssertEqual(visible.files.map(\.path), ["Note.md"])
    }

    private func checkPush(_ flag: String) async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("Committed")
        _ = try await vault.commit()
        do {
            _ = try await vault.client.sync(at: vault.root, remote: vault.origin, author: vault.author) { event in
                guard event.phase == .push, event.total == 0 else { return }
                do {
                    try vault.git("update-index", "--" + flag, "Note.md")
                    try vault.save("Later edit")
                } catch {
                    XCTFail("Failed to prepare edit during push")
                }
            }
            XCTFail("Reported a late hidden edit as pushed")
        } catch GitFailure.dirty {}
        XCTAssertEqual(try vault.run(["show", "HEAD:Note.md"], in: vault.origin), "Committed")
        XCTAssertEqual(try vault.read(), "Later edit")
        try vault.git("update-index", "--no-" + flag, "Note.md")
        _ = try await vault.commit()
        let outcome = try await vault.sync()
        XCTAssertEqual(outcome, .pushed)
        XCTAssertEqual(try vault.run(["show", "HEAD:Note.md"], in: vault.origin), "Later edit")
    }
}
#endif
