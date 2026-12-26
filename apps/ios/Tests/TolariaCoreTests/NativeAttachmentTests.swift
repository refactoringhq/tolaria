import XCTest
@testable import TolariaCore

final class NativeAttachmentTests: XCTestCase {
    func testInvalidTextDoesNotPoisonTheNextIndex() async throws {
        for name in ["Old.txt", "Records.CSV", "draft.md"] {
            let fixture = try OperationFixture()
            defer { try? fixture.close() }
            try fixture.save("A.md", "# Keep")
            let url = fixture.home.appending(path: name)
            try Data([0xff, 0xfe, 0x41, 0x00]).write(to: url)
            do {
                _ = try await AttachmentStore(root: fixture.root).importFile(url)
                XCTFail("Accepted invalid text")
            } catch {
                XCTAssertFalse(fixture.exists("attachments"))
            }
            let index = try await fixture.disk.snapshot()
            XCTAssertEqual(index.files.map(\.path), ["A.md"])
        }
    }

    func testPrivateNoteProtectsTheImportedFileEvenIfInsertionIsCancelled() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let source = fixture.home.appending(path: "photo.jpg")
        try Data([0xff, 0xd8, 0xff]).write(to: source)
        let protection = try VaultUploadProtection(root: fixture.root, home: fixture.home)
        let store = AttachmentStore(root: fixture.root)
        let photo = try await store.importFile(source, protectingWith: protection)
        XCTAssertTrue(try protection.paths().contains(photo.path))
        let publicPhoto = try await store.importFile(source)
        XCTAssertFalse(try protection.paths().contains(publicPhoto.path))
    }

    func testIndexMatchesANoteAndAnImageAfterImport() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let store = AttachmentStore(root: fixture.root)
        let file = fixture.home.appending(path: "notes.md")
        try Data("# Notes".utf8).write(to: file)
        let note = try await store.importFile(file)
        let image = fixture.home.appending(path: "sunset.jpg")
        let bytes = Data([0xff, 0xd8, 0xff, 0x01])
        try bytes.write(to: image)
        let photo = try await store.importFile(image)
        let snapshot = try await fixture.disk.snapshot()
        XCTAssertEqual(snapshot.folders, ["attachments"])
        XCTAssertEqual(snapshot.files.first { $0.path == note.path }?.source, "# Notes")
        XCTAssertEqual(photo.markup, "![sunset.jpg](\(photo.path))")
        XCTAssertEqual(try fixture.bytes(photo.path), bytes)
        try await fixture.run(.move(from: note.path, to: "New.md"))
    }
}
