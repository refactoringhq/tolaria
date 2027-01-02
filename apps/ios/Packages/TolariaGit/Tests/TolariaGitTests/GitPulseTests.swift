#if os(macOS)
import XCTest
@testable import TolariaGit

final class GitPulseTests: XCTestCase {
    func testReadCommittedVersionsWithoutTouchingDirtyWorktreeIndexOrRemote() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("Local commit")
        let tip = try await vault.commit()
        try vault.save("Staged")
        try vault.run(["add", "--", "Note.md"], in: vault.root)
        try vault.save("Unsaved worktree")
        try FileManager.default.moveItem(at: vault.origin, to: vault.base.appending(path: "offline.git"))
        let before = try snapshot(vault)
        let history = try await vault.client.pulse(at: vault.root)
        XCTAssertEqual(history.branch, "main")
        XCTAssertEqual(history.commits.count, 3)
        let first = try XCTUnwrap(history.commits.first)
        XCTAssertEqual(first.id, tip)
        XCTAssertEqual(first.subject, "Local update")
        let changes = try await vault.client.pulseChanges(at: vault.root, commit: first)
        XCTAssertEqual(changes.files.map(\.path), ["Note.md"])
        let file = try XCTUnwrap(changes.files.first)
        XCTAssertEqual(file.kind, .modified)
        let versions = try await vault.client.pulsePreview(at: vault.root, file: file)
        XCTAssertEqual(versions.before, .text("Second version", truncated: false))
        XCTAssertEqual(versions.after, .text("Local commit", truncated: false))
        XCTAssertEqual(try snapshot(vault), before)
    }

    func testNormalizationOnlyRenameKeepsBothDeltasAndTheirPreviewsDistinct() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        let blob = try vault.run(["rev-parse", "HEAD:Note.md"], in: vault.root)
        let composed = try commitTree(in: vault, blob: blob, ending: [0xC3, 0xA9])
        let decomposed = try commitTree(in: vault, blob: blob, ending: [0x65, 0xCC, 0x81])
        XCTAssertNotEqual(composed, decomposed)
        let history = try await vault.client.pulse(at: vault.root)
        let tip = try XCTUnwrap(history.commits.first)
        let changes = try await vault.client.pulseChanges(at: vault.root, commit: tip)
        let added = try XCTUnwrap(changes.files.first { $0.kind == .added })
        let removed = try XCTUnwrap(changes.files.first { $0.kind == .deleted })
        XCTAssertEqual(added.path, removed.path)
        XCTAssertNotEqual(added.id, removed.id)
        let insertion = try await vault.client.pulsePreview(at: vault.root, file: added)
        let deletion = try await vault.client.pulsePreview(at: vault.root, file: removed)
        XCTAssertEqual(insertion.after, .text("Second version", truncated: false))
        XCTAssertEqual(deletion.after, .deleted)
    }

    func testRootDeletionBinaryAndOversize() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.run(["rm", "Note.md"], in: vault.root)
        try Data([0, 1, 2]).write(to: vault.root.appending(path: "image.bin"))
        try vault.save(String(repeating: "a", count: 300_000), at: vault.root.appending(path: "Large.md"))
        try vault.run(["add", "-A"], in: vault.root)
        try commit(in: vault)
        let history = try await vault.client.pulse(at: vault.root)
        let root = try XCTUnwrap(history.commits.last)
        let initial = try await vault.client.pulseChanges(at: vault.root, commit: root)
        XCTAssertEqual(initial.files.first?.kind, .added)
        let latest = try XCTUnwrap(history.commits.first)
        let changes = try await vault.client.pulseChanges(at: vault.root, commit: latest)
        XCTAssertEqual(changes.files.count, 3)
        let deletion = try XCTUnwrap(changes.files.first { $0.path == "Note.md" })
        XCTAssertEqual(deletion.kind, .deleted)
        let removed = try await vault.client.pulsePreview(at: vault.root, file: deletion)
        XCTAssertEqual(removed.before, .text("Second version", truncated: false))
        XCTAssertEqual(removed.after, .deleted)
        let binary = try XCTUnwrap(changes.files.first { $0.path == "image.bin" })
        let image = try await vault.client.pulsePreview(at: vault.root, file: binary)
        XCTAssertEqual(image.after, .binary)
        let large = try XCTUnwrap(changes.files.first { $0.path == "Large.md" })
        let limited = try await vault.client.pulsePreview(at: vault.root, file: large)
        XCTAssertNil(limited.after)
    }

    func testShallowTipIsNotMisrepresentedAsInitialCommit() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try vault.run(["clone", "--depth=1", "--no-tags", vault.origin.absoluteString, vault.root.path])
        let shallow = try vault.read(".git/shallow")
        let history = try await vault.client.pulse(at: vault.root)
        XCTAssertEqual(history.commits.count, 1)
        let entry = try XCTUnwrap(history.commits.first)
        XCTAssertTrue(entry.shallow)
        do {
            _ = try await vault.client.pulseChanges(at: vault.root, commit: entry)
            XCTFail("Invented a parent for a shallow commit")
        } catch GitFailure.staleReview {}
        XCTAssertEqual(try vault.read(".git/shallow"), shallow)
    }

    func testRejectsStaleDetailAndPendingCheckoutWithoutRecovering() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        let history = try await vault.client.pulse(at: vault.root)
        let selected = try XCTUnwrap(history.commits.first)
        let changes = try await vault.client.pulseChanges(at: vault.root, commit: selected)
        let file = try XCTUnwrap(changes.files.first)
        try vault.save("Third version")
        _ = try await vault.commit()
        do {
            _ = try await vault.client.pulseChanges(at: vault.root, commit: selected)
            XCTFail("Accepted superseded history")
        } catch GitFailure.staleReview {}
        do {
            _ = try await vault.client.pulsePreview(at: vault.root, file: file)
            XCTFail("Accepted superseded change")
        } catch GitFailure.staleReview {}
        let marker = ".git/tolaria-checkout.json"
        try vault.save("pending", at: vault.root.appending(path: marker))
        do {
            _ = try await vault.client.pulse(at: vault.root)
            XCTFail("Read during interrupted checkout")
        } catch GitFailure.staleReview {}
        XCTAssertEqual(try vault.read(marker), "pending")
        XCTAssertEqual(try vault.read(), "Third version")
    }

    func testUnbornBranchAndBoundedCommitAndFileCounts() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try vault.run(["init", "-b", "writing", vault.root.path])
        let empty = try await vault.client.pulse(at: vault.root)
        XCTAssertEqual(empty.branch, "writing")
        XCTAssertTrue(empty.commits.isEmpty)
        for _ in 0..<25 { try commit(in: vault) }
        for index in 0..<110 {
            try vault.save("Sample", at: vault.root.appending(path: "task-\(index).md"))
        }
        try vault.run(["add", "-A"], in: vault.root)
        try commit(in: vault)
        let history = try await vault.client.pulse(at: vault.root)
        XCTAssertEqual(history.commits.count, 25)
        let tip = try XCTUnwrap(history.commits.first)
        let batch = try await vault.client.pulseChanges(at: vault.root, commit: tip)
        XCTAssertEqual(batch.files.count, 100)
        XCTAssertTrue(batch.truncated)
    }

    // Keep both forms of Café out of Process.arguments and the filesystem. Only raw tree
    // object bytes contain the filename, so the two trees differ even on normalizing volumes.
    private func commitTree(in vault: GitFixture, blob: String, ending: [UInt8]) throws -> String {
        var bytes = Data("100644 Caf".utf8)
        bytes.append(contentsOf: ending)
        bytes.append(contentsOf: ".md\0".utf8)
        for offset in stride(from: 0, to: blob.count, by: 2) {
            bytes.append(try XCTUnwrap(UInt8(blob.dropFirst(offset).prefix(2), radix: 16)))
        }
        let fixture = vault.base.appending(path: "fixture.tree")
        try bytes.write(to: fixture)
        let tree = try vault.run(["hash-object", "-w", "-t", "tree", fixture.path], in: vault.root)
        let commit = try vault.run(["-c", "user.name=Tester", "-c", "user.email=local@example.invalid",
                                    "commit-tree", tree, "-p", "HEAD", "-m", "Checked in"], in: vault.root)
        try vault.run(["update-ref", "HEAD", commit], in: vault.root)
        return tree
    }

    private func snapshot(_ vault: GitFixture) throws -> [Data] {
        try ["Note.md", ".git/index", ".git/HEAD", ".git/config", ".git/refs/heads/main"].map {
            try Data(contentsOf: vault.root.appending(path: $0))
        }
    }

    private func commit(in vault: GitFixture) throws {
        try vault.run(["-c", "user.name=Tester", "-c", "user.email=local@example.invalid",
                       "commit", "--allow-empty", "-m", "Checked in"], in: vault.root)
    }
}
#endif
