import XCTest
@testable import TolariaCore

final class FileUtilityTests: XCTestCase {
    func testDeepLinkUsesOnlyExactInventoryPathsAndKeepsReservedCharacters() throws {
        let path = "Travel/日本 100% #1?.png"
        let url = try XCTUnwrap(NoteLink(vault: "my-vault", path: path)?.url)
        let link = try XCTUnwrap(NoteLink(url: url))
        let library = Library(notes: [])
        let file = try XCTUnwrap(AssetReference(path))
        XCTAssertEqual(link.destination(in: library, assets: [path]), .asset(file))
        XCTAssertNil(link.destination(in: library, assets: [file.name, "Travel/日本 100% "]))
        XCTAssertNil(link.destination(in: library, assets: []))
    }

    func testMarkdownLinksKeepNoteSemanticsAndRejectHiddenOrEncodedTraversal() throws {
        let note = Note(path: "Folder/a.md", source: "# Test", modified: .distantPast)
        let link = try XCTUnwrap(NoteLink(vault: "desk", path: note.path))
        let library = Library(notes: [note])
        XCTAssertEqual(link.destination(in: library, assets: []), .note(note))
        XCTAssertNil(link.destination(in: Library(notes: []), assets: [note.path]))
        for path in [".git/config", "%2e%2e/image.png", "https:photo.jpg", ".settings/key"] {
            let unsafe = try XCTUnwrap(NoteLink(vault: "desk", path: path))
            XCTAssertNil(unsafe.destination(in: library, assets: [path]))
        }
    }

    func testFilesPickerOpensOnlyAnExistingVaultDirectory() throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.write("value", to: "Items/Notes/a.txt")
        let folder = try VaultFolderAccess(root: fixture.home, folder: "Items/Notes")
        XCTAssertEqual(folder.url.path, fixture.home.appendingPathComponent("Items/Notes").path)
        XCTAssertEqual(try VaultFolderAccess(root: fixture.home, folder: "").url.path, fixture.home.path)
        for path in ["Items/Notes/a.txt", "Items/Missing", "../escape", "/tmp", ".git"] {
            XCTAssertThrowsError(try VaultFolderAccess(root: fixture.home, folder: path))
        }
    }

    func testFilesPickerRejectsSymbolicLinksInTheRootAndSubfolders() throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.write("value", to: "Items/Notes/a.txt")
        let link = fixture.home.appendingPathComponent("Shortcut")
        try FileManager.default.createSymbolicLink(at: link, withDestinationURL: fixture.home)
        XCTAssertThrowsError(try VaultFolderAccess(root: fixture.home, folder: "Shortcut/Items"))
        XCTAssertThrowsError(try VaultFolderAccess(root: link, folder: "Items/Notes"))
    }

    func testMovingAnAssetRetargetsMarkdownAndWikiReferencesWithoutEditingTheAsset() throws {
        let fixture = try VaultStorageFixture(self)
        let note = "![photo](old%20name.png)\r\n[[old name.png]]\r\n"
        try fixture.write(note, to: "Notes.md")
        try fixture.write("", to: "old name.png")
        let bytes = Data([0, 3, 255])
        let image = fixture.home.appendingPathComponent("old name.png")
        try bytes.write(to: image)
        let folder = fixture.home.appendingPathComponent("Work")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
        let files = [
            VaultFile(path: "Notes.md", source: note, modified: .distantPast),
            VaultFile(path: "old name.png", source: "", modified: .distantPast)
        ]
        let snapshot = VaultSnapshot(files: files, folders: ["Work"])
        let catalog = try VaultOperationCatalog(snapshot, root: fixture.home, alias: nil)
        let move = VaultOperation.move(from: "old name.png", to: "Work/old name.png")
        let plan = try VaultOperationPlan(action: move, catalog: catalog, record: fixture.home)
        XCTAssertEqual(plan.moved, ["old name.png": "Work/old name.png"])
        XCTAssertEqual(plan.edits.map(\.path), ["Notes.md"])
        let expected = "![photo](Work/old%20name.png)\r\n[[Work/old name.png]]\r\n"
        XCTAssertEqual(plan.edits.first?.after, Data(expected.utf8))
        XCTAssertEqual(try Data(contentsOf: image), bytes)
    }

    func testPreviewRotationWrapsAfterFourClockwiseTurns() {
        var rotation = PreviewRotation.upright
        for expected in [PreviewRotation.right, .down, .left, .upright] {
            rotation.turnClockwise()
            XCTAssertEqual(rotation, expected)
        }
    }
}
