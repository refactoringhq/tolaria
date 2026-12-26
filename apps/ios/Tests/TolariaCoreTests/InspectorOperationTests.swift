import XCTest
@testable import TolariaCore

final class InspectorOperationTests: XCTestCase {
    let source = "---\ntitle: Old\ncolor: yellow\n---\n# Keep this\nSee [[old#Header|me]]\n"
    let path = "Work/old.md"

    func testTitleAndAllReferencesMoveAndUndoAsOneEdit() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, source)
        try fixture.save("Ref.md", "See [[Work/old|Title]]\n")
        let change = try await fixture.run(title("New name"))
        let next = "Work/new-name.md"
        XCTAssertEqual(change.moved[path], next)
        XCTAssertFalse(fixture.exists(path))
        let relocated = try XCTUnwrap(String(data: fixture.bytes(next), encoding: .utf8))
        XCTAssertTrue(relocated.contains("New name"))
        XCTAssertTrue(relocated.contains("color: yellow"))
        XCTAssertTrue(relocated.contains("[[Work/new-name#Header|me]]"))
        XCTAssertEqual(try fixture.bytes("Ref.md"), Data("See [[Work/new-name|Title]]\n".utf8))
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(path), Data(source.utf8))
        XCTAssertEqual(try fixture.bytes("Ref.md"), Data("See [[Work/old|Title]]\n".utf8))
        XCTAssertFalse(fixture.exists(next))
    }

    func testCollisionPreservesNewTitleAndBothOriginalPaths() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, source)
        try fixture.save("Work/taken.md", "Original")
        let change = try await fixture.run(title("Taken"))
        XCTAssertTrue(change.moved.isEmpty)
        let edited = try XCTUnwrap(String(data: fixture.bytes(path), encoding: .utf8))
        XCTAssertTrue(edited.contains("Taken"))
        XCTAssertEqual(try fixture.bytes("Work/taken.md"), Data("Original".utf8))
    }

    func testRemovingRelationshipOffersUndoAndPreservesScalarStyle() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let source = "---\nrelated: '[[New|alias]]'\n---\n# A"
        try fixture.save(path, source)
        let note = Note(path: path, source: source, modified: Date())
        let group = try XCTUnwrap(InspectorSnapshot(note: note).group(for: "related"))
        let action = try VaultOperation.removeRelationship(from: note, group: group, index: 0)
        let result = try await fixture.run(action)
        XCTAssertEqual(VaultFeedback(action, result: result)?.key, "mobile.workspace.action.relationshipRemoved")
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(path), Data(source.utf8))
    }

    private func title(_ value: String) throws -> VaultOperation {
        let note = Note(path: path, source: source, modified: Date())
        return try VaultOperation.updateTitle(note, to: value, kind: .text)
    }
}
