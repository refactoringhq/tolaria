#if os(macOS)
import XCTest
@testable import TolariaGit

final class GitPulseRestoreTests: XCTestCase {
    func testReviewPreservesDirtyWorktreeIndexAndExactCommittedBytesOffline() async throws {
        let fixture = try GitFixture()
        defer { try? fixture.close() }
        try await fixture.clone()
        let bytes = Data("\u{FEFF}# Café\r\n\r\n👩🏽‍💻\r\n".utf8)
        try bytes.write(to: fixture.root.appending(path: "Note.md"))
        _ = try await fixture.commit()
        try fixture.save("Unsaved work")
        try FileManager.default.moveItem(at: fixture.origin, to: fixture.base.appending(path: "offline.git"))
        let head = try fixture.run(["rev-parse", "HEAD"], in: fixture.root)
        let index = try Data(contentsOf: fixture.root.appending(path: ".git/index"))
        let file = try await firstFile(fixture)
        let review = try await fixture.client.pulseRestore(at: fixture.root, file: file)
        try await fixture.client.validatePulseRestore(at: fixture.root, review: review)
        XCTAssertEqual(Data(review.source.utf8), bytes)
        XCTAssertEqual(try fixture.read(), "Unsaved work")
        XCTAssertEqual(try Data(contentsOf: fixture.root.appending(path: ".git/index")), index)
        XCTAssertEqual(try fixture.run(["rev-parse", "HEAD"], in: fixture.root), head)
    }

    func testConfirmationRejectsBranchMovementAndStagedOrHiddenEdits() async throws {
        let fixture = try GitFixture()
        defer { try? fixture.close() }
        try await fixture.clone()
        let file = try await firstFile(fixture)
        try fixture.save("Pending")
        let review = try await fixture.client.pulseRestore(at: fixture.root, file: file)
        for flag in ["skip-worktree", "assume-unchanged"] {
            try fixture.run(["update-index", "--" + flag, "Note.md"], in: fixture.root)
            await refused { try await fixture.client.validatePulseRestore(at: fixture.root, review: review) }
            try fixture.run(["update-index", "--no-" + flag, "Note.md"], in: fixture.root)
        }
        try fixture.run(["add", "--", "Note.md"], in: fixture.root)
        await refused { _ = try await fixture.client.pulseRestore(at: fixture.root, file: file) }
        try fixture.run(["switch", "-c", "later"], in: fixture.root)
        await refused { try await fixture.client.validatePulseRestore(at: fixture.root, review: review) }
        XCTAssertEqual(try fixture.read(), "Pending")
    }

    func testValidationAtPublicationRejectsSameCommitOnAnotherBranchOrStaging() async throws {
        for command in [["switch", "-c", "later"], ["add", "--", "Note.md"]] {
            let fixture = try GitFixture()
            defer { try? fixture.close() }
            try await fixture.clone()
            let file = try await firstFile(fixture)
            try fixture.save("Local edits")
            let review = try await fixture.client.pulseRestore(at: fixture.root, file: file)
            try await fixture.client.validatePulseRestore(at: fixture.root, review: review)
            try review.requireCurrent(at: fixture.root)
            // While the transaction is waiting to enter the workspace writer.
            try fixture.run(command, in: fixture.root)
            XCTAssertThrowsError(try review.requireCurrent(at: fixture.root))
            XCTAssertEqual(try fixture.read(), "Local edits")
        }
    }

    func testUntrackedIgnoredReusedPathIsNotARestoreDestination() async throws {
        let fixture = try GitFixture()
        defer { try? fixture.close() }
        try await fixture.clone()
        try fixture.run(["rm", "--cached", "Note.md"], in: fixture.root)
        try fixture.save("Note.md\n", at: fixture.root.appending(path: ".gitignore"))
        try fixture.run(["add", ".gitignore"], in: fixture.root)
        let author = ["-c", "user.name=Writer", "-c", "user.email=writer@example.invalid"]
        try fixture.run(author + ["commit", "-m", "Untrack"], in: fixture.root)
        let file = try await firstFile(fixture, index: 1)
        await refused { _ = try await fixture.client.pulseRestore(at: fixture.root, file: file) }
        XCTAssertEqual(try fixture.read(), "Second version")
    }

    func testEmbeddedNullBytePastLibgit2PrefixIsTreatedAsBinaryAndRefused() async throws {
        let fixture = try GitFixture()
        defer { try? fixture.close() }
        try await fixture.clone()
        var bytes = Data(repeating: 0x61, count: 9_000)
        bytes.append(0)
        bytes.append(contentsOf: Data("tail".utf8))
        try bytes.write(to: fixture.root.appending(path: "Note.md"))
        _ = try await fixture.commit()
        try fixture.save("Clean local note")
        let file = try await firstFile(fixture)
        let preview = try await fixture.client.pulsePreview(at: fixture.root, file: file)
        XCTAssertEqual(preview.after, .binary)
        await refused { _ = try await fixture.client.pulseRestore(at: fixture.root, file: file) }
        XCTAssertEqual(try fixture.read(), "Clean local note")
    }

    private func firstFile(_ fixture: GitFixture, index: Int = 0) async throws -> GitPulse.File {
        let history = try await fixture.client.pulse(at: fixture.root)
        let changes = try await fixture.client.pulseChanges(at: fixture.root, commit: history.commits[index])
        return try XCTUnwrap(changes.files.first)
    }

    private func refused(_ action: () async throws -> Void) async {
        do {
            try await action()
            XCTFail("Accepted an unverified restore")
        } catch { XCTAssertTrue(error is GitFailure) }
    }
}
#endif
