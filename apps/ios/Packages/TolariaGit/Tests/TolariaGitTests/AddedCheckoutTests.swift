#if os(macOS)
import XCTest
@testable import TolariaGit

final class AddedCheckoutTests: XCTestCase {
    func testExpoAlreadyWroteNewExecutableBeforeInterruption() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.stageAddition()
        let newFile = vault.root.appending(path: "Tool")
        let attributes = try FileManager.default.attributesOfItem(atPath: newFile.path)
        try await vault.client.recover(at: vault.root)
        let after = try FileManager.default.attributesOfItem(atPath: newFile.path)
        XCTAssertEqual(attributes[.systemFileNumber] as? NSNumber, after[.systemFileNumber] as? NSNumber)
        XCTAssertEqual(try vault.read("Tool"), "Script")
        XCTAssertEqual(try vault.read("New.md"), "New")
        XCTAssertEqual(try vault.read(), "Updated")
        XCTAssertEqual(try vault.read("Scratch.md"), "Local")
        XCTAssertTrue(try vault.run(["ls-files", "-s", "Tool"], in: vault.root).hasPrefix("100755 "))
        XCTAssertEqual(try vault.run(["diff", "--cached", "--name-only"], in: vault.root), "")
        XCTAssertFalse(FileManager.default.fileExists(atPath: vault.checkoutIntent.path))
    }

    func testAlreadyStagedMatchingAdditionIsNotDuplicated() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.stageAddition()
        try vault.run(["add", "--chmod=+x", "--", "Tool"], in: vault.root)
        try await vault.client.recover(at: vault.root)
        XCTAssertEqual(try vault.read("Tool"), "Script")
        XCTAssertEqual(try vault.read("New.md"), "New")
        XCTAssertEqual(try vault.run(["diff", "--cached", "--name-only"], in: vault.root), "")
        XCTAssertFalse(FileManager.default.fileExists(atPath: vault.checkoutIntent.path))
    }

    func testAlreadyWrittenReplacementCanChangeBetweenFileAndDirectory() async throws {
        for (folder, originalIndex) in [(true, false), (false, false), (true, true), (false, true)] {
            let vault = try GitFixture()
            defer { try? vault.close() }
            try await vault.stageReplacement(folder: folder)
            if originalIndex { try vault.run(["read-tree", "HEAD"], in: vault.root) }
            try await vault.client.recover(at: vault.root)
            let path = folder ? "Notes/A.md" : "Notes"
            XCTAssertEqual(try vault.read(path), "Replacement")
            XCTAssertEqual(try vault.run(["diff", "--cached", "--name-only"], in: vault.root), "")
            XCTAssertFalse(FileManager.default.fileExists(atPath: vault.checkoutIntent.path))
        }
    }

    func testMismatchedAdditionBlocksAllCheckoutWrites() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.stageAddition()
        try vault.save("Private", at: vault.root.appending(path: "Tool"))
        try await vault.expectBlocked()
        XCTAssertEqual(try vault.read("Tool"), "Private")
        XCTAssertEqual(try vault.run(["ls-files", "--", "Tool"], in: vault.root), "")
    }

    func testUnrelatedStagedPathsAreNeverAbsorbedByRecovery() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.stageAddition()
        try vault.run(["add", "--", "Scratch.md"], in: vault.root)
        try await vault.expectBlocked()
        XCTAssertEqual(try vault.run(["show", ":Scratch.md"], in: vault.root), "Local")
    }
}

private extension GitFixture {
    var checkoutIntent: URL { root.appending(path: ".git/tolaria-checkout.json") }

    func stageAddition() async throws {
        try await clone()
        try save("Script", at: other.appending(path: "Tool"))
        try run(["add", "--chmod=+x", "--", "Tool"])
        try changeRemote("Updated")
        try changeRemote("New", path: "New.md")
        try interruptAfterFetch()
        try save("Local", at: root.appending(path: "Scratch.md"))
        try save("Script", at: root.appending(path: "Tool"))
    }

    func stageReplacement(folder: Bool) async throws {
        let old = folder ? "Notes" : "Notes/A.md"
        let new = folder ? "Notes/A.md" : "Notes"
        try makeParent(old, in: other)
        try changeRemote("Initial", path: old)
        try await clone()
        try run(["rm", "--", old])
        try makeParent(new, in: other)
        try changeRemote("Replacement", path: new)
        try interruptAfterFetch()
        try run(["rm", "--", old], in: root)
        try makeParent(new, in: root)
        try save("Replacement", at: root.appending(path: new))
    }

    func makeParent(_ path: String, in directory: URL) throws {
        let parent = directory.appending(path: path).deletingLastPathComponent()
        try FileManager.default.createDirectory(at: parent, withIntermediateDirectories: true)
    }

    func interruptAfterFetch() throws {
        try run(["fetch", "origin"], in: root)
        let before = try run(["rev-parse", "HEAD"], in: root)
        let target = try run(["rev-parse", "origin/main"], in: root)
        let value: [String: Any] = ["version": 1, "branch": "main", "before": before, "target": target]
        try JSONSerialization.data(withJSONObject: value).write(to: checkoutIntent)
    }

    func expectBlocked() async throws {
        do {
            try await client.recover(at: root)
            XCTFail("Overwrote newer work")
        } catch GitFailure.dirty {}
        XCTAssertEqual(try read(), "Second version")
        XCTAssertFalse(FileManager.default.fileExists(atPath: root.appending(path: "New.md").path))
        XCTAssertTrue(FileManager.default.fileExists(atPath: checkoutIntent.path))
    }
}
#endif
