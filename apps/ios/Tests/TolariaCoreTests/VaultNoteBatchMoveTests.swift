import XCTest
@testable import TolariaCore

final class VaultNoteBatchMoveTests: XCTestCase {
    private let paths = ["Old/A.md", "B.md"]
    private let first = "\u{FEFF}# A\r\n[B](../B.md)\r\n"
    private let second = "[[Old/A|Read]]"
    private let index = "[A](../Old/A.md)"
    private var action: VaultOperation { .moveNotes(paths: paths, folder: "New") }

    private func populate(_ fixture: OperationFixture) throws {
        try fixture.save(paths[0], first)
        try fixture.save(paths[1], second)
        try fixture.save("New/Index.md", index)
    }

    private func assertOriginals(_ fixture: OperationFixture) throws {
        XCTAssertEqual(try fixture.bytes(paths[0]), Data(first.utf8))
        XCTAssertEqual(try fixture.bytes(paths[1]), Data(second.utf8))
        XCTAssertEqual(try fixture.bytes("New/Index.md"), Data(index.utf8))
        XCTAssertFalse(fixture.exists("New/A.md"))
    }

    func testOneUndoAcrossRelaunchRestoresBothSourcesAndEveryRewrittenLink() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try populate(fixture)
        let change = try await fixture.run(action)
        XCTAssertEqual(change.moved, [paths[0]: "New/A.md", paths[1]: "New/B.md"])
        XCTAssertEqual(try fixture.bytes("New/A.md"), Data("\u{FEFF}# A\r\n[B](B.md)\r\n".utf8))
        XCTAssertEqual(try fixture.bytes("New/B.md"), Data("[[New/A|Read]]".utf8))
        XCTAssertEqual(try fixture.bytes("New/Index.md"), Data("[A](A.md)".utf8))
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        let undone = try await reopened.undo()
        XCTAssertTrue(undone.canRedo)
        XCTAssertFalse(undone.canUndo)
        try assertOriginals(fixture)
        let redone = try await reopened.redo()
        XCTAssertEqual(redone.moved, change.moved)
        XCTAssertFalse(fixture.exists(paths[1]))
    }

    func testLaterCollisionOrMissingSourceRejectsTheWholeBatch() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try populate(fixture)
        try fixture.save("New/b.MARKDOWN", "Other")
        try fixture.save("Elsewhere/a.md", "Another")
        for selected in [paths, [paths[0], "Elsewhere/a.md"], [paths[0], "Gone.md"], [paths[0], "New"]] {
            do {
                try await fixture.run(.moveNotes(paths: selected, folder: "New"))
                XCTFail("Accepted invalid selection")
            } catch {}
            try assertOriginals(fixture)
            XCTAssertEqual(try fixture.bytes("New/b.MARKDOWN"), Data("Other".utf8))
        }
    }

    func testRecoveryAfterFirstTransferCompletesExactlyOneUndoableSubmission() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try populate(fixture)
        let interrupted = VaultOperations(root: fixture.root, home: fixture.home) { _ in
            throw CocoaError(.fileWriteUnknown)
        }
        let snapshot = try await fixture.disk.snapshot()
        do {
            try await interrupted.perform(action, expecting: snapshot, trackSubmission: true)
            XCTFail("Expected a suspended operation")
        } catch let pending as InterruptedSubmission {
            let recovered = try await fixture.operations.recover()
            XCTAssertEqual(recovered.completedSubmission, pending.record)
            XCTAssertEqual(recovered.moved.count, 2)
            XCTAssertEqual(recovered.relocationEdits.count, 3)
        }
        try await fixture.operations.undo()
        try assertOriginals(fixture)
    }

    func testUndoRejectsReplacementBeforeRevertingAnyTextOrTransfers() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try populate(fixture)
        try await fixture.run(action)
        try fixture.save("New/B.md", "Newer")
        do {
            try await fixture.operations.undo()
            XCTFail("Undid a newer revision")
        } catch WorkspaceFileError.externalChange {}
        XCTAssertEqual(try fixture.bytes("New/B.md"), Data("Newer".utf8))
        XCTAssertEqual(try fixture.bytes("New/Index.md"), Data("[A](A.md)".utf8))
        XCTAssertFalse(fixture.exists(paths[0]))
    }
}
