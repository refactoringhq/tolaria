import XCTest
@testable import TolariaCore

final class LiteralUndoTests: XCTestCase {
    let path = "Notes/log.txt"
    let before = "\u{FEFF}literal\r\n---\r\nkey: :\r\n"
    let after = "\u{FEFF}literal\r\n---\r\nkey: :\r\n2026\r\n"

    func testLiteralFileUndoIsIndependentOfMarkupAndSurvivesReopening() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, before)
        let change = try await fixture.run(.literal(path: path, before: before, after: after))
        XCTAssertTrue(change.canUndo)
        XCTAssertEqual(try fixture.bytes(path), Data(after.utf8))
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        try await reopened.undo()
        XCTAssertEqual(try fixture.bytes(path), Data(before.utf8))
        try await reopened.redo()
        XCTAssertEqual(try fixture.bytes(path), Data(after.utf8))
    }

    func testAnInterveningExternalChangeBlocksLiteralSaveAndUndo() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "External")
        await expectVaultError { _ = try await fixture.run(.literal(path: self.path,
                                                                     before: self.before, after: self.after)) }
        XCTAssertEqual(try fixture.bytes(path), Data("External".utf8))
        try await fixture.run(.literal(path: path, before: "External", after: after))
        try fixture.save(path, "Newer")
        await expectVaultError { _ = try await fixture.operations.undo() }
        XCTAssertEqual(try fixture.bytes(path), Data("Newer".utf8))
    }
}
