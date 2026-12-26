#if os(macOS)
import XCTest
@testable import TolariaGit

final class IgnoredAttachmentTests: XCTestCase {
    let path = "attachments/Photo.jpg"

    func testPushedNoteDoesNotImplyIgnoredPhotoReachedSecondClone() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try vault.changeRemote("attachments/\n", path: ".gitignore")
        try await vault.clone()
        try attach(in: vault)
        let markup = "![Photo](attachments/Photo.jpg)"
        try vault.save(markup)
        _ = try await vault.commit()
        let outcome = try await vault.sync()
        XCTAssertEqual(outcome, .pushed)
        let second = vault.base.appending(path: "second")
        try await vault.client.clone(remote: vault.origin, to: second)
        XCTAssertEqual(try String(contentsOf: second.appending(path: "Note.md"), encoding: .utf8), markup)
        XCTAssertFalse(FileManager.default.fileExists(atPath: second.appending(path: path).path))
        let missing = try await vault.client.ignoredPaths(at: vault.root, among: [path, "Note.md", "attachments"])
        XCTAssertEqual(missing, [path])
        XCTAssertEqual(try vault.read(path), "Original bytes")
        let dirty = try await vault.client.isDirty(at: vault.root)
        XCTAssertFalse(dirty)
    }

    func testTrackedAndNegatedFilesAreNotLocalOnlyAndRemovedPathsClear() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        let tracked = "attachments/Tracked.jpg"
        let allowed = "attachments/Allowed.jpg"
        try attach(in: vault, at: tracked)
        _ = try await vault.commit()
        try vault.save("attachments/*.jpg\n!attachments/Allowed.jpg\n", at: vault.root.appending(path: ".gitignore"))
        try attach(in: vault, at: allowed)
        try attach(in: vault)
        _ = try await vault.commit()
        let paths = [path, path, tracked, allowed, "attachments/absent.jpg"]
        let ignored = try await vault.client.ignoredPaths(at: vault.root, among: paths)
        XCTAssertEqual(ignored, [path])
        try FileManager.default.removeItem(at: vault.root.appending(path: path))
        let after = try await vault.client.ignoredPaths(at: vault.root, among: paths)
        XCTAssertTrue(after.isEmpty)
    }

    func testChangingIgnoreRuleMakesExistingPictureEligibleForNextCommit() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try vault.changeRemote("attachments/\n", path: ".gitignore")
        try await vault.clone()
        try attach(in: vault)
        let before = try await vault.client.ignoredPaths(at: vault.root, among: [path])
        XCTAssertEqual(before, [path])
        try vault.save("", at: vault.root.appending(path: ".gitignore"))
        _ = try await vault.commit()
        _ = try await vault.sync()
        let after = try await vault.client.ignoredPaths(at: vault.root, among: [path])
        XCTAssertTrue(after.isEmpty)
        XCTAssertEqual(try vault.run(["show", "HEAD:" + path], in: vault.origin), "Original bytes")
    }

    func testFreshNonignoredFileMustNotBecomeAnAcknowledgedDeletion() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try attach(in: vault)
        do {
            _ = try await vault.client.ignoredPaths(at: vault.root, among: [path], verifyingTracked: true)
            XCTFail("Untracked local bytes were treated as synced")
        } catch GitFailure.dirty {}
        XCTAssertEqual(try vault.read(path), "Original bytes")
    }

    func testDoesNotInspectUnsafePathsOrFollowLinks() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        let link = vault.root.appending(path: "attachments")
        try FileManager.default.createSymbolicLink(at: link, withDestinationURL: vault.other)
        for unsafe in ["../Note.md", ".git/config", "Note.md\0suffix", "attachments/Note.md"] {
            do {
                _ = try await vault.client.ignoredPaths(at: vault.root, among: [unsafe])
                XCTFail("Accepted an unsafe path")
            } catch GitFailure.unsafeRepository {}
        }
    }

    private func attach(in vault: GitFixture, at destination: String? = nil) throws {
        let file = vault.root.appending(path: destination ?? path)
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try vault.save("Original bytes", at: file)
    }
}
#endif
