import XCTest
@testable import TolariaCore

final class AssetRemovalTests: XCTestCase {
    let path = "images/figure.bin"
    let bytes = Data([0, 0xFF, 0x80, 0, 3])

    func testRemovalAndUndoRetainOriginalBinary() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, bytes)
        let preview = try PreparedFile(name: "figure.bin", bytes: bytes)
        let change = try await fixture.run(.delete(path: path, preview: preview))
        XCTAssertEqual(change.deleted, [path])
        XCTAssertFalse(fixture.exists(path))
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(path), bytes)
    }

    func testReplacementAfterOpenCannotBeRemovedEvenWithSameLength() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, bytes)
        let asset = try XCTUnwrap(AssetReference(path))
        let preview = try PreparedFile(asset: asset, root: fixture.root)
        let replacement = Data(bytes.reversed())
        try fixture.save(path, replacement)
        do {
            try await fixture.run(.delete(path: path, preview: preview))
            XCTFail("Removed a file the user never saw")
        } catch WorkspaceFileError.externalChange {}
        XCTAssertEqual(try fixture.bytes(path), replacement)
    }

    func testMoveCannotPublishAnUnseenVersionOrRewriteLinksToIt() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, bytes)
        let note = "![[images/figure.bin]]"
        try fixture.save("main.md", note)
        let preview = try PreparedFile(name: "figure.bin", bytes: bytes)
        let replacement = Data(bytes.reversed())
        try fixture.save(path, replacement)
        do {
            try await fixture.run(.move(from: path, to: "other.bin", preview: preview))
            XCTFail("Moved an unseen file")
        } catch WorkspaceFileError.externalChange {}
        XCTAssertFalse(fixture.exists("other.bin"))
        XCTAssertEqual(try fixture.bytes(path), replacement)
        XCTAssertEqual(try fixture.bytes("main.md"), Data(note.utf8))
    }

    func testMoveCannotTurnAnAssetIntoAWorkspaceDefinition() async throws {
        for folder in ["views", "layouts"] {
            let fixture = try OperationFixture()
            defer { try? fixture.close() }
            try fixture.save(folder + "/other.yml", "name: Other")
            try fixture.save("notes.yml", "name: Notes")
            let preview = try PreparedFile(name: "notes.yml", bytes: Data("name: Notes".utf8))
            let destination = folder + "/notes.yml"
            do {
                try await fixture.run(.move(from: "notes.yml", to: destination, preview: preview))
                XCTFail("Published an asset as metadata")
            } catch WorkspaceFileError.invalidPath {}
            XCTAssertFalse(fixture.exists(destination))
            XCTAssertTrue(fixture.exists("notes.yml"))
        }
    }

    func testPreviewCannotDeleteMarkdownOrViewMetadata() async throws {
        for name in ["views/mine.json", "layouts/mine.json", "mine.md"] {
            let fixture = try OperationFixture()
            defer { try? fixture.close() }
            let data = Data("{}".utf8)
            try fixture.save(name, data)
            let preview = try PreparedFile(name: (name as NSString).lastPathComponent, bytes: data)
            do {
                try await fixture.run(.delete(path: name, preview: preview))
                XCTFail("Accepted an invalid asset target")
            } catch {}
            XCTAssertEqual(try fixture.bytes(name), data)
        }
    }
}
