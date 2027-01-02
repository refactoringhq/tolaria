import XCTest
@testable import TolariaCore

final class TrashBoundaryTests: XCTestCase {
    func testVaultSwapDuringDeleteStopsBeforeSecondTransfer() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "A")
        try fixture.save("B.md", "B")
        let root = fixture.root
        let saved = fixture.home.appending(path: "previous")
        let operations = VaultOperations(root: root, home: fixture.home) { step in
            guard step == 0 else { return }
            try FileManager.default.moveItem(at: root, to: saved)
            try FileManager.default.createDirectory(at: root, withIntermediateDirectories: false)
            try Data("B".utf8).write(to: root.appending(path: "B.md"))
        }
        let deletion = VaultOperation.bulk(paths: ["A.md", "B.md"], action: .delete)
        await expectVaultError { try await operations.perform(deletion, expecting: fixture.disk.snapshot()) }
        XCTAssertEqual(try fixture.bytes("B.md"), Data("B".utf8))
        try FileManager.default.moveItem(at: root, to: fixture.home.appending(path: "replacement"))
        try FileManager.default.moveItem(at: saved, to: root)
        _ = try await operations.recover()
        let items = try await operations.trashItems()
        XCTAssertEqual(Set(items.map(\.path)), ["A.md", "B.md"])
    }

    func testPurgeRetiresDependentHistoryAndKeepsUnrelatedUndo() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let earlier = Note(path: "Keep.md", source: "Keep", modified: Date())
        let note = Note(path: "A.md", source: "A", modified: Date())
        _ = try await fixture.operations.create([earlier])
        _ = try await fixture.operations.create([note])
        try await fixture.run(.revision(VaultRevisionRequest(path: "A.md", before: "A", after: "Edited")))
        try await fixture.run(.delete(path: "A.md"))
        let items = try await fixture.operations.trashItems()
        let change = try await fixture.operations.purgeTrash(try XCTUnwrap(items.first))
        XCTAssertTrue(change.canUndo)
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        let undo = try await reopened.undo()
        XCTAssertFalse(undo.canUndo)
        XCTAssertFalse(fixture.exists("Keep.md"))
        try await reopened.redo()
        XCTAssertEqual(try fixture.bytes("Keep.md"), Data("Keep".utf8))
        XCTAssertFalse(fixture.exists("A.md"))
    }
}
