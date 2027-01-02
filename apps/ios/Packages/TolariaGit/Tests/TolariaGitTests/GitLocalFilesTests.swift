#if os(macOS)
import XCTest
@testable import TolariaGit

final class GitLocalFilesTests: XCTestCase {
    func testFinalInventoryRejectsTrackedEditMadeAfterSync() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        let result = try await vault.sync()
        XCTAssertEqual(result, .unchanged)
        try vault.save("Edited while reloading")
        let local = try await vault.client.localFiles(at: vault.root, among: [])
        XCTAssertTrue(local.isEmpty)
        do {
            _ = try await vault.client.localFiles(at: vault.root, among: [], verifyingTracked: true)
            XCTFail("Acknowledged changed bytes in a tracked file")
        } catch GitFailure.dirty {}
        XCTAssertEqual(try vault.read(), "Edited while reloading")
        XCTAssertEqual(try vault.run(["status", "--porcelain"], in: vault.root), " M Note.md")
    }

    func testIncludesHiddenPackagesDependenciesAndNestedIgnoredFilesWithoutAnIndexedHint() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try vault.changeRemote(".env\n.private/\n*.bundle/\nnode_modules/\n", path: ".gitignore")
        try await vault.clone()
        let paths = [".env", ".private/nested/key", "Images.bundle/assets/a.png", "node_modules/a/.cache/b"]
        for path in paths { try put(path, in: vault) }
        let local = try await vault.client.localFiles(at: vault.root, among: [], verifyingTracked: true)
        XCTAssertEqual(local, Set(paths))
        XCTAssertEqual(try vault.read(".env"), "Local bytes")
        XCTAssertFalse(local.contains { $0.hasPrefix(".git/") })
        let dirty = try await vault.client.isDirty(at: vault.root)
        XCTAssertFalse(dirty)
    }

    func testRechecksNestedRulesAndDoesNotAcknowledgeANewlyUntrackedFile() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        let ignored = "Folder/.private/Local.md"
        let rule = "Folder/.gitignore"
        try put(rule, in: vault, source: ".private/\n")
        _ = try await vault.commit()
        try put(ignored, in: vault)
        let hints = ["Note.md", "Folder", "Folder", "Missing"]
        let before = try await vault.client.localFiles(at: vault.root, among: hints, verifyingTracked: true)
        XCTAssertEqual(before, [ignored])
        try put(rule, in: vault, source: "")
        let after = try await vault.client.localFiles(at: vault.root, among: hints)
        XCTAssertTrue(after.isEmpty)
        do {
            _ = try await vault.client.localFiles(at: vault.root, among: hints, verifyingTracked: true)
            XCTFail("Untracked bytes cannot be acknowledged after an ignore rule disappears")
        } catch GitFailure.dirty {}
        XCTAssertEqual(try vault.read(ignored), "Local bytes")
    }

    func testTrackedIgnoredAndRemovedFilesStayOutOfLocalInventory() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try put(".env", in: vault)
        _ = try await vault.commit()
        try put(".gitignore", in: vault, source: ".env\n*.tmp\n!included.tmp\n")
        try put("included.tmp", in: vault)
        _ = try await vault.commit()
        try put("visible.tmp", in: vault)
        let hints = [".env", "visible.tmp"]
        let current = try await vault.client.localFiles(at: vault.root, among: hints, verifyingTracked: true)
        XCTAssertEqual(current, ["visible.tmp"])
        try FileManager.default.removeItem(at: vault.root.appending(path: "visible.tmp"))
        let removed = try await vault.client.localFiles(at: vault.root, among: hints, verifyingTracked: true)
        XCTAssertTrue(removed.isEmpty)
    }

    func testRefusesUnsafeCallerPathsAndSymlinksInsideAnIgnoredDirectory() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try vault.changeRemote(".hidden/\n", path: ".gitignore")
        try await vault.clone()
        for unsafe in ["../Note.md", ".git/config", "Note.md\0suffix"] {
            do {
                _ = try await vault.client.localFiles(at: vault.root, among: [unsafe])
                XCTFail("Invalid hint must be rejected")
            } catch GitFailure.unsafeRepository {}
        }
        try put(".hidden/keep", in: vault)
        let link = vault.root.appending(path: ".hidden/other")
        try FileManager.default.createSymbolicLink(at: link, withDestinationURL: vault.other)
        do {
            _ = try await vault.client.localFiles(at: vault.root, among: ["Note.md"])
            XCTFail("Ignored directories cannot hide symlinks")
        } catch GitFailure.unsafeRepository {}
    }

    private func put(_ path: String, in vault: GitFixture, source: String = "Local bytes") throws {
        let file = vault.root.appending(path: path)
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try vault.save(source, at: file)
    }
}
#endif
