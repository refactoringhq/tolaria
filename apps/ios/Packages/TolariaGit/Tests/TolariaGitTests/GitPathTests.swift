#if os(macOS)
import XCTest
@testable import TolariaGit

final class GitPathTests: XCTestCase {
    func testCloneDoesNotPublishSymlinks() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        let link = vault.other.appending(path: "Linked.md")
        try FileManager.default.createSymbolicLink(at: link, withDestinationURL: vault.base)
        try vault.run(["add", "Linked.md"])
        try vault.changeRemote("New")
        do {
            try await vault.clone()
            XCTFail("Published an unsafe working copy")
        } catch GitFailure.unsafeRepository {}
        XCTAssertFalse(FileManager.default.fileExists(atPath: vault.root.path))
    }

    func testCommitDoesNotStageSymlinks() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        let link = vault.root.appending(path: "Linked.md")
        try FileManager.default.createSymbolicLink(at: link, withDestinationURL: vault.base)
        do {
            _ = try await vault.commit()
            XCTFail("Staged an external link")
        } catch GitFailure.unsafeRepository {}
        XCTAssertEqual(try vault.run(["ls-files"], in: vault.root), "Note.md")
    }

    func testRejectsWorkingCopyReachedThroughSymbolicLink() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        let alias = vault.base.appending(path: "alias")
        try FileManager.default.createSymbolicLink(at: alias, withDestinationURL: vault.root)
        do {
            _ = try await vault.client.isDirty(at: alias)
            XCTFail("Opened vault through a link")
        } catch GitFailure.unsafeRepository {}
    }

    func testRejectsLinkedGitMetadataBeforeCreatingObjects() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        let refs = vault.root.appending(path: ".git/refs")
        let outside = vault.base.appending(path: "unexpected")
        try FileManager.default.moveItem(at: refs, to: outside)
        try FileManager.default.createSymbolicLink(at: refs, withDestinationURL: outside)
        let head = outside.appending(path: "heads/main")
        let before = try Data(contentsOf: head)
        try vault.save("Unexpected edit")
        do {
            _ = try await vault.commit()
            XCTFail("Followed a linked ref directory")
        } catch GitFailure.unsafeRepository {}
        XCTAssertEqual(try Data(contentsOf: head), before)
    }

    func testRefusesSymlinkInIncomingTreeWithoutExposingOutsideFile() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        let local = vault.base.appending(path: "outside.md")
        try vault.save("Protected", at: local)
        let link = vault.other.appending(path: "Linked.md")
        try FileManager.default.createSymbolicLink(at: link, withDestinationURL: local)
        try vault.run(["add", "Linked.md"])
        try vault.changeRemote("New")
        do {
            _ = try await vault.sync()
            XCTFail("Published external symlink")
        } catch GitFailure.unsafeRepository {}
        XCTAssertEqual(try vault.read(), "Second version")
        XCTAssertFalse(FileManager.default.fileExists(atPath: vault.root.appending(path: "Linked.md").path))
        XCTAssertEqual(try Data(contentsOf: local), Data("Protected".utf8))
    }

    func testIncomingDirectorySwapPreservesIgnoredChild() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.changeRemote("Ignored.md", path: ".gitignore")
        try FileManager.default.createDirectory(at: vault.other.appending(path: "Notes"),
                                                withIntermediateDirectories: false)
        try vault.changeRemote("Tracked", path: "Notes/A.md")
        _ = try await vault.sync()
        try vault.save("Keep", at: vault.root.appending(path: "Notes/Ignored.md"))
        try vault.run(["rm", "-r", "Notes"])
        try vault.changeRemote("Replacement", path: "Notes")
        do {
            _ = try await vault.sync()
            XCTFail("Replaced user-owned children")
        } catch is GitFailure {}
        XCTAssertEqual(try vault.read("Notes/Ignored.md"), "Keep")
        XCTAssertEqual(try vault.read("Notes/A.md"), "Tracked")
    }
}
#endif
