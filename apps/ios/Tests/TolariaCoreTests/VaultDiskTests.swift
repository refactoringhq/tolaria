import XCTest
@testable import TolariaCore

final class VaultDiskTests: XCTestCase {
    func testCreateCompareAndSwapAndDeleteUseExactUTF8() async throws {
        let fixture = try VaultStorageFixture(self)
        try FileManager.default.createDirectory(at: fixture.root, withIntermediateDirectories: true)
        let disk = fixture.disk
        let path = "Notes/Home.md"
        let original = "caf\u{00E9}"
        let differentBytes = "cafe\u{0301}"
        try await disk.write(path, source: original, expecting: nil)
        await expectVaultError { try await disk.write(path, source: "replace", expecting: nil) }
        await expectVaultError { try await disk.write(path, source: "replace", expecting: differentBytes) }
        await expectVaultError { try await disk.delete(path, expecting: "stale") }
        let untouched = try await disk.read(path)
        XCTAssertEqual(Data(untouched.utf8), Data(original.utf8))
        try await disk.write(path, source: "new", expecting: original)
        try await disk.delete(path, expecting: "new")
        let empty = try await disk.snapshot()
        XCTAssertTrue(empty.files.isEmpty)
        XCTAssertEqual(empty.folders, ["Notes"])
        await expectVaultError { try await disk.delete(path, expecting: "new") }
    }

    func testRejectsTraversalAndSymlinksIncludingParentFolders() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.write("Private", to: "other/secret.md")
        try FileManager.default.createDirectory(at: fixture.root, withIntermediateDirectories: true)
        let link = fixture.root.appendingPathComponent("link")
        let target = fixture.home.appendingPathComponent("other")
        try FileManager.default.createSymbolicLink(at: link, withDestinationURL: target)
        let disk = fixture.disk
        for path in ["link/secret.md", "../../../other/secret.md", ".git/config", "/tmp/bad", "x//file.md"] {
            await expectVaultError { _ = try await disk.read(path) }
            await expectVaultError { try await disk.write(path, source: "Oops", expecting: nil) }
        }
        await expectVaultError { try await disk.delete("link/secret.md", expecting: "Private") }
        await expectVaultError { _ = try await disk.snapshot() }
        XCTAssertEqual(try String(contentsOf: fixture.home.appendingPathComponent("other/secret.md")), "Private")
    }

    func testRejectsExternalRootAndUnfinishedGitCheckout() async throws {
        let fixture = try VaultStorageFixture(self)
        let outside = VaultDisk(root: fixture.home, home: fixture.home)
        await expectVaultError { _ = try await outside.snapshot() }
        try fixture.write("Pending", to: "Documents/Local Vaults/desk/.git/tolaria-checkout.json")
        let disk = fixture.disk
        await expectVaultError { _ = try await disk.snapshot() }
        await expectVaultError { try await disk.write("new.md", source: "New", expecting: nil) }
    }

    func testRecoversInterruptedMobileSaveBeforeReading() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.write("Old", to: "Documents/Local Vaults/desk/a.md")
        var recovery = try managedWorkspaceText(fixture.root.absoluteString, home: fixture.home)
        recovery.afterStage = { stage in
            if stage == .published { throw CocoaError(.fileWriteUnknown) }
        }
        XCTAssertThrowsError(try recovery.write("a.md", content: "Published"))
        let restored = try await fixture.disk.read("a.md")
        XCTAssertEqual(restored, "Published")
        XCTAssertFalse(FileManager.default.fileExists(atPath: recovery.journal.path))
    }
}
