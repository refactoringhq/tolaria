import XCTest
@testable import TolariaCore

final class DocumentRevisionTests: XCTestCase {
    func testFlagsFollowTheSameDurableUndoOrderAsMoves() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let source = "# One\n"
        try fixture.save("one.md", source)
        let updated = "---\n_favorite: true\n---\n# One\n"
        let action = VaultOperation.revise(path: "one.md", before: source, after: updated)
        let change = try await fixture.run(action)
        XCTAssertEqual(change.changedPaths, ["one.md"])
        XCTAssertTrue(change.canUndo)
        try await fixture.run(.move(from: "one.md", to: "other.md"))
        let relaunched = VaultOperations(root: fixture.root, home: fixture.home)
        try await relaunched.undo()
        XCTAssertEqual(try fixture.bytes("one.md"), Data(updated.utf8))
        try await relaunched.undo()
        XCTAssertEqual(try fixture.bytes("one.md"), Data(source.utf8))
        try await relaunched.redo()
        XCTAssertEqual(try fixture.bytes("one.md"), Data(updated.utf8))
    }

    func testStalePropertyEditDoesNotChangeNewerBytes() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "# Café")
        let action = VaultOperation.revise(path: "A.md", before: "# Cafe\u{301}", after: "Other")
        await expectVaultError { _ = try await fixture.run(action) }
        XCTAssertEqual(try fixture.bytes("A.md"), Data("# Café".utf8))
    }
}
