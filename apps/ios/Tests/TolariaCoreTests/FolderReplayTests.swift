import XCTest
@testable import TolariaCore

final class FolderReplayTests: XCTestCase {
    private struct Interruption: Error {}
    private let move = VaultOperation.move(from: "Old", to: "New")
    private let asset = Data([0, 255, 17, 0])

    private func seed(_ fixture: OperationFixture) throws {
        try fixture.save("Old/Sub/Note.md", "# Note\r\n[[Old/Target]]\r\n")
        try fixture.save("Old/Target.md", "# Target\n")
        try fixture.save("Old/Sub/photo.png", asset)
        try fixture.save("Index.md", "See [[Old/Sub/Note|Read]]\r\n")
        try FileManager.default.createDirectory(at: fixture.root.appending(path: "Old/Empty"),
                                                withIntermediateDirectories: false)
    }

    private func interrupt(_ fixture: OperationFixture, at step: Int) -> VaultOperations {
        VaultOperations(root: fixture.root, home: fixture.home, alias: "Lab") { current in
            if current == step { throw Interruption() }
        }
    }

    private func check(_ fixture: OperationFixture, folder: String, image: Data) throws {
        XCTAssertEqual(try fixture.bytes("Index.md"), Data("See [[\(folder)/Sub/Note|Read]]\r\n".utf8))
        XCTAssertEqual(try fixture.bytes("\(folder)/Sub/Note.md"), Data("# Note\r\n[[\(folder)/Target]]\r\n".utf8))
        XCTAssertEqual(try fixture.bytes("\(folder)/Sub/photo.png"), image)
        XCTAssertTrue(fixture.exists("\(folder)/Empty"))
        XCTAssertFalse(fixture.exists(folder == "Old" ? "New" : "Old"))
    }

    func testExternalAssetChangeAfterLinkWriteCannotStartPartialUndo() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try seed(fixture)
        let interrupted = interrupt(fixture, at: 1)
        let snapshot = try await fixture.disk.snapshot()
        try await stop { try await interrupted.perform(self.move, expecting: snapshot) }
        try check(fixture, folder: "New", image: asset)
        let changed = Data([0, 255, 18, 0])
        try fixture.save("New/Sub/photo.png", changed)
        try await fixture.operations.recover()
        do {
            try await fixture.operations.undo()
            XCTFail("Undo must reject an unrelated change inside the moved folder")
        } catch WorkspaceFileError.externalChange {}
        try check(fixture, folder: "New", image: changed)
        let reopened = try await fixture.operations.recover()
        XCTAssertFalse(reopened.resumedAction)
        try fixture.save("New/Sub/photo.png", asset)
        try await fixture.operations.undo()
        try check(fixture, folder: "Old", image: asset)
    }

    func testMissingOriginalParentRejectsUndoBeforeWritingLinks() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("Parent/Old/Note.md", "# Keep\n")
        try fixture.save("Index.md", "[[Parent/Old/Note]]")
        try await fixture.run(.move(from: "Parent/Old", to: "New"))
        let parent = fixture.root.appending(path: "Parent")
        try FileManager.default.removeItem(at: parent)
        do {
            try await fixture.operations.undo()
            XCTFail("Expected a missing parent")
        } catch {
            XCTAssertEqual(error as? WorkspaceFileError, .externalChange)
        }
        XCTAssertEqual(try fixture.bytes("Index.md"), Data("[[New/Note]]".utf8))
        let reopened = try await fixture.operations.recover()
        XCTAssertTrue(reopened.canUndo && !reopened.resumedAction)
        try FileManager.default.createDirectory(at: parent, withIntermediateDirectories: false)
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes("Index.md"), Data("[[Parent/Old/Note]]".utf8))
        XCTAssertEqual(try fixture.bytes("Parent/Old/Note.md"), Data("# Keep\n".utf8))
    }

    func testRestartAtEachStepOfMoveUndoAndRedo() async throws {
        for step in 0...1 {
            let fixture = try OperationFixture()
            defer { try? fixture.close() }
            try seed(fixture)
            let interrupted = interrupt(fixture, at: step)
            let snapshot = try await fixture.disk.snapshot()
            try await stop { try await interrupted.perform(self.move, expecting: snapshot) }
            let moved = try await fixture.operations.recover()
            XCTAssertTrue(moved.resumedAction && moved.canUndo && !moved.canRedo)
            try check(fixture, folder: "New", image: asset)
            try await stop { try await interrupted.undo() }
            let undone = try await fixture.operations.recover()
            XCTAssertTrue(undone.resumedAction && undone.canRedo && !undone.canUndo)
            try check(fixture, folder: "Old", image: asset)
            try await stop { try await interrupted.redo() }
            let redone = try await fixture.operations.recover()
            XCTAssertTrue(redone.resumedAction && redone.canUndo && !redone.canRedo)
            try check(fixture, folder: "New", image: asset)
            let settled = try await fixture.operations.recover()
            XCTAssertFalse(settled.resumedAction)
        }
    }

    private func stop(_ action: () async throws -> VaultChange) async throws {
        do {
            _ = try await action()
            XCTFail("Expected interruption")
        } catch is Interruption {}
    }
}
