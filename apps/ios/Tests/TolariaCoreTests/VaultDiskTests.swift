import XCTest
@testable import TolariaCore

final class VaultDiskTests: XCTestCase {
    func testSnapshotKeepsChildrenWithTheirParentAheadOfSimilarSiblings() async throws {
        let fixture = try VaultStorageFixture(self)
        let leaves = ["Field notes/Maps", "Field/Maps/Empty", "Field/Maps 2", "Field/Chapter 10", "Field/Chapter 2"]
        for path in leaves {
            let directory = fixture.root.appendingPathComponent(path, isDirectory: true)
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        }
        let snapshot = try await fixture.disk.snapshot()
        XCTAssertEqual(snapshot.folders, [
            "Field", "Field/Chapter 2", "Field/Chapter 10", "Field/Maps", "Field/Maps/Empty",
            "Field/Maps 2", "Field notes", "Field notes/Maps"
        ])
        XCTAssertTrue(snapshot.files.isEmpty)
    }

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
            await expectVaultError { _ = try await disk.readSelection(path) }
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

    func testWaitingForOneFileDoesNotPreventADifferentNoteFromSaving() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.write("Original", to: "Documents/Local Vaults/desk/slow.md")
        let disk = fixture.disk
        let waiting = expectation(description: "Coordinated file request started")
        let release = DispatchSemaphore(value: 0)
        let selection = Task {
            try await disk.readSelection("slow.md") { file, path in
                waiting.fulfill()
                if release.wait(timeout: .now() + 4) == .timedOut {
                    XCTFail("Reading the selected note held the save barrier")
                }
                return try file.read(path)
            }
        }
        await fulfillment(of: [waiting], timeout: 2)
        try await disk.write("other.md", source: "Saved", expecting: nil)
        release.signal()
        let text = try await selection.value
        let other = try await disk.readSelection("other.md")
        XCTAssertEqual(text, "Original")
        XCTAssertEqual(other, "Saved")
    }

    func testRecoversInterruptedMobileSaveBeforeReading() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.write("Old", to: "Documents/Local Vaults/desk/a.md")
        var recovery = try managedWorkspaceText(fixture.root.absoluteString, home: fixture.home)
        recovery.afterStage = { stage in
            if stage == .published { throw CocoaError(.fileWriteUnknown) }
        }
        XCTAssertThrowsError(try recovery.write("a.md", content: "Published"))
        let restored = try await fixture.disk.readSelection("a.md")
        XCTAssertEqual(restored, "Published")
        XCTAssertFalse(FileManager.default.fileExists(atPath: recovery.journal.path))
    }
}
