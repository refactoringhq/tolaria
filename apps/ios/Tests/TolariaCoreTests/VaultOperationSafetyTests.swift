import XCTest
@testable import TolariaCore

final class VaultOperationSafetyTests: XCTestCase {
    func testBulkFlagsUndoAsOneStepAndFurtherEditsClearRedo() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "# A\r\n")
        try fixture.save("B.md", "---\ntags: [hello] # keep\n---\n# B")
        let affected = ["B.md", "A.md"]
        let result = try await fixture.run(.bulk(paths: affected, action: .organize))
        XCTAssertEqual(result.changedPaths, Set(affected))
        let organized = try await fixture.disk.read("A.md")
        XCTAssertTrue(organized.contains("_organized: true\r\n"))
        _ = try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes("A.md"), Data("# A\r\n".utf8))
        XCTAssertEqual(try fixture.bytes("B.md"), Data("---\ntags: [hello] # keep\n---\n# B".utf8))
        let fresh = try await fixture.run(.bulk(paths: affected, action: .archive))
        XCTAssertFalse(fresh.canRedo)
        _ = try await fixture.run(.bulk(paths: affected, action: .restore))
        let restored = try await fixture.disk.read("B.md")
        XCTAssertFalse(Note(path: "B.md", source: restored, modified: .distantPast).archived)
    }

    func testWholeBatchPreflightAndUndoRejectExternalChanges() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "A")
        try fixture.save("B.md", "B")
        let before = try await fixture.disk.snapshot()
        try fixture.save("B.md", "Later")
        let action = VaultOperation.bulk(paths: ["A.md", "B.md"], action: .archive)
        do {
            _ = try await fixture.operations.perform(action, expecting: before)
            XCTFail("Accepted stale note")
        } catch WorkspaceFileError.externalChange {}
        XCTAssertEqual(try fixture.bytes("A.md"), Data("A".utf8))
        try await fixture.run(action)
        let saved = try fixture.bytes("A.md")
        try fixture.save("B.md", "External")
        do {
            _ = try await fixture.operations.undo()
            XCTFail("Overwrote newer bytes on undo")
        } catch WorkspaceFileError.externalChange {}
        XCTAssertEqual(try fixture.bytes("A.md"), saved)
        XCTAssertEqual(try fixture.bytes("B.md"), Data("External".utf8))
    }

    func testCannotRemoveNewChildrenOnUndoOfFolderCreation() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try await fixture.run(.createFolder(path: "A"))
        try fixture.save("A/External.md", "New")
        do {
            _ = try await fixture.operations.undo()
            XCTFail("Removed a folder with new content")
        } catch WorkspaceFileError.externalChange {}
        XCTAssertEqual(try fixture.bytes("A/External.md"), Data("New".utf8))
    }

    func testRejectsPortableCollisionsAndDescendantMoves() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A/Note.md", "Note")
        for path in ["a", "A/Note.MD", "../Outside", "Missing/Child", "CON.md", "Folder.", "A/Bad:", ".git"] {
            do {
                _ = try await fixture.run(.createFolder(path: path))
                XCTFail("Accepted invalid destination \(path)")
            } catch {}
        }
        do {
            _ = try await fixture.run(.move(from: "A", to: "A/Sub"))
            XCTFail("Moved folder under itself")
        } catch {}
        XCTAssertEqual(try fixture.bytes("A/Note.md"), Data("Note".utf8))
    }

    func testFolderDeletionRestoresEmptySubfoldersAndUnopenedAssets() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let bytes = Data([0, 0xFF, 8])
        try fixture.save("Photo/image.png", bytes)
        try fixture.save("Photographs/keep.md", "Keep")
        try await fixture.run(.createFolder(path: "Photo/Empty"))
        try await fixture.run(.delete(path: "Photo"))
        XCTAssertFalse(fixture.exists("Photo"))
        XCTAssertTrue(fixture.exists("Photographs/keep.md"))
        _ = try await fixture.operations.undo()
        XCTAssertTrue(fixture.exists("Photo/Empty"))
        XCTAssertEqual(try fixture.bytes("Photo/image.png"), bytes)
    }

    func testInterruptedRenameReplaysInboundEditsAndRemainsUndoable() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("Old.md", "# Old")
        try fixture.save("Link.md", "[[Old]]")
        let interrupted = VaultOperations(root: fixture.root, home: fixture.home) { _ in
            throw CocoaError(.fileWriteUnknown)
        }
        do {
            _ = try await interrupted.perform(.move(from: "Old.md", to: "New.md"), expecting: fixture.disk.snapshot())
            XCTFail("Expected interruption")
        } catch CocoaError.fileWriteUnknown {}
        XCTAssertTrue(fixture.exists("New.md"))
        _ = try await fixture.operations.recover()
        XCTAssertEqual(try fixture.bytes("Link.md"), Data("[[New]]".utf8))
        _ = try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes("Link.md"), Data("[[Old]]".utf8))
        XCTAssertEqual(try fixture.bytes("Old.md"), Data("# Old".utf8))
    }
}
