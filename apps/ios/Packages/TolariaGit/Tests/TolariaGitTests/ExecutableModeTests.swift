#if os(macOS)
import XCTest
@testable import TolariaGit

final class ExecutableModeTests: XCTestCase {
    func testExpoCopyKeepsExecutableAcrossUnrelatedAndDirectEdits() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.cloneExecutable()
        let config = try vault.read(".git/config")
        let dirty = try await vault.client.isDirty(at: vault.root)
        XCTAssertFalse(dirty)
        try vault.save("Other", at: vault.root.appending(path: "Other.md"))
        _ = try await vault.commit()
        try vault.checkExecutable("Second version")
        try vault.save("Phone")
        _ = try await vault.commit()
        try vault.checkExecutable("Phone")
        XCTAssertEqual(try vault.read(".git/config"), config)
    }

    func testIncomingPermissionOnlyChangeSurvivesFirstPhoneEdit() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.pushExecutableMode()
        _ = try await vault.sync()
        try vault.checkExecutable("Second version")
        try vault.save("After sync")
        _ = try await vault.commit()
        try vault.checkExecutable("After sync")
    }

    func testNewAndChangedExecutablePermissionsAreCommitted() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.run(["config", "core.filemode", "false"], in: vault.root)
        let files = FileManager.default
        let note = vault.root.appending(path: "Note.md")
        try files.setAttributes([.posixPermissions: 0o755], ofItemAtPath: note.path)
        let dirty = try await vault.client.isDirty(at: vault.root)
        XCTAssertTrue(dirty)
        let tool = vault.root.appending(path: "Tool")
        try vault.save("Sample", at: tool)
        try files.setAttributes([.posixPermissions: 0o755], ofItemAtPath: tool.path)
        _ = try await vault.commit()
        try vault.checkExecutable("Second version")
        XCTAssertTrue(try vault.run(["ls-tree", "HEAD", "--", "Tool"], in: vault.root).hasPrefix("100755 "))
    }

    func testRemovingExecutableRemotelyKeepsSyncedTreeClean() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try vault.pushExecutableMode()
        try await vault.clone()
        try vault.run(["update-index", "--chmod=-x", "Note.md"])
        try vault.run(["commit", "-m", "Regular file"])
        try vault.run(["push", "origin", "main"])
        _ = try await vault.sync()
        XCTAssertTrue(try vault.run(["ls-files", "-s", "Note.md"], in: vault.root).hasPrefix("100644 "))
        let dirty = try await vault.client.isDirty(at: vault.root)
        XCTAssertFalse(dirty)
    }

    func testExecutableCheckoutResumesAfterExpoLostTheDiskBit() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.cloneExecutable()
        try vault.interruptExecutable()
        try await vault.client.recover(at: vault.root)
        try vault.checkExecutable("Incoming")
        XCTAssertFalse(FileManager.default.fileExists(atPath: vault.intent.path))
        let dirty = try await vault.client.isDirty(at: vault.root)
        XCTAssertFalse(dirty)
    }

    func testDifferentBytesBlockCheckoutRegardlessOfMode() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.cloneExecutable()
        try vault.interruptExecutable()
        try vault.save("New local work")
        do {
            try await vault.client.recover(at: vault.root)
            XCTFail("Replaced local bytes")
        } catch GitFailure.dirty {}
        XCTAssertEqual(try vault.read(), "New local work")
        XCTAssertTrue(FileManager.default.fileExists(atPath: vault.intent.path))
    }

    func testExplicitStagedModeChangeBlocksCheckout() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.cloneExecutable()
        try vault.interruptExecutable()
        try vault.run(["update-index", "--chmod=-x", "Note.md"], in: vault.root)
        do {
            try await vault.client.recover(at: vault.root)
            XCTFail("Replaced separately staged permissions")
        } catch GitFailure.dirty {}
        XCTAssertTrue(try vault.run(["ls-files", "-s", "Note.md"], in: vault.root).hasPrefix("100644 "))
        XCTAssertTrue(FileManager.default.fileExists(atPath: vault.intent.path))
    }
}

private extension GitFixture {
    var intent: URL { root.appending(path: ".git/tolaria-checkout.json") }

    func pushExecutableMode() throws {
        try run(["update-index", "--chmod=+x", "Note.md"])
        try run(["commit", "-m", "Record executable"])
        try run(["push", "origin", "main"])
    }

    func cloneExecutable() async throws {
        try pushExecutableMode()
        try await clone()
        let path = root.appending(path: "Note.md").path
        try FileManager.default.setAttributes([.posixPermissions: 0o644], ofItemAtPath: path)
    }

    func interruptExecutable() throws {
        try run(["config", "core.filemode", "false"])
        try changeRemote("Incoming")
        try run(["fetch", "origin"], in: root)
        let before = try run(["rev-parse", "HEAD"], in: root)
        let target = try run(["rev-parse", "origin/main"], in: root)
        let value: [String: Any] = ["version": 1, "branch": "main", "before": before, "target": target]
        try JSONSerialization.data(withJSONObject: value).write(to: intent)
    }

    func checkExecutable(_ expected: String) throws {
        XCTAssertEqual(try read(), expected)
        XCTAssertEqual(try run(["show", "HEAD:Note.md"], in: root), expected)
        XCTAssertTrue(try run(["ls-tree", "HEAD", "--", "Note.md"], in: root).hasPrefix("100755 "))
        XCTAssertTrue(try run(["ls-files", "-s", "Note.md"], in: root).hasPrefix("100755 "))
    }
}
#endif
