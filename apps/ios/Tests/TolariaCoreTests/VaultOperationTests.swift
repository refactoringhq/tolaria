import XCTest
@testable import TolariaCore

final class VaultOperationTests: XCTestCase {
    func testCreateNestedEmptyFolderAndUndoAcrossLaunches() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try await fixture.run(.createFolder(path: "Work"))
        let result = try await fixture.run(.createFolder(path: "Work/Empty"))
        XCTAssertTrue(result.canUndo)
        XCTAssertTrue(fixture.exists("Work/Empty"))
        let relaunched = VaultOperations(root: fixture.root, home: fixture.home)
        let undo = try await relaunched.undo()
        XCTAssertTrue(undo.canRedo)
        XCTAssertFalse(fixture.exists("Work/Empty"))
        XCTAssertTrue(fixture.exists("Work"))
        _ = try await relaunched.redo()
        XCTAssertTrue(fixture.exists("Work/Empty"))
    }

    func testRenameSubtreePreservesAssetAndRewritesOnlyUnambiguousLinks() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let source = "\u{FEFF}---\r\nrelation: \"[[Work/A.md|Here]]\" # comment\r\n---\r\n" +
            "[[Work/A#Headline|One]] [[Lab/Work/A]] [[A]] \u{0065}\u{0301}\r\n" +
            "\u{60}[[Work/A]]\u{60}\r\n~~~\r\n[[Work/A]]\r\n~~~\r\n"
        try fixture.save("Types/Project.md", source)
        try fixture.save("Work/A.md", "# Keep Title\n[[Work/B]]\n")
        try fixture.save("Work/B.md", "Bytes")
        try fixture.save("Outside/A.md", "# Other\n")
        try fixture.save("Work/image.png", Data([0, 0xFF, 3]))
        let result = try await fixture.run(.move(from: "Work", to: "Plans"))
        XCTAssertEqual(result.moved["Work/A.md"], "Plans/A.md")
        XCTAssertFalse(fixture.exists("Work"))
        XCTAssertEqual(try fixture.bytes("Plans/A.md"), Data("# Keep Title\n[[Plans/B]]\n".utf8))
        XCTAssertEqual(try fixture.bytes("Plans/image.png"), Data([0, 0xFF, 3]))
        let expected = source.replacingOccurrences(of: "Work/A.md|", with: "Plans/A|")
            .replacingOccurrences(of: "Work/A#", with: "Plans/A#")
            .replacingOccurrences(of: "Lab/Work/A", with: "Lab/Plans/A")
        XCTAssertEqual(try fixture.bytes("Types/Project.md"), Data(expected.utf8))
        _ = try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes("Types/Project.md"), Data(source.utf8))
        XCTAssertEqual(try fixture.bytes("Work/A.md"), Data("# Keep Title\n[[Work/B]]\n".utf8))
        _ = try await fixture.operations.redo()
        XCTAssertEqual(try fixture.bytes("Types/Project.md"), Data(expected.utf8))
    }

    func testMovingNoteKeepsHeadingAndRebasesRelativeMarkdown() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("Topic.md", "# Heading\r\n![](Images/Photo.png)\r\n")
        try fixture.save("Images/Photo.png", Data([0, 1]))
        try fixture.save("Notes/Ref.md", "[[Heading]] [Topic](../Topic.md#part) [[Topic|Title]]\n")
        try await fixture.run(.move(from: "Topic.md", to: "Notes/Revised.md"))
        XCTAssertEqual(try fixture.bytes("Notes/Revised.md"), Data("# Heading\r\n![](../Images/Photo.png)\r\n".utf8))
        let expected = "[[Notes/Revised]] [Topic](Revised.md#part) [[Notes/Revised|Title]]\n"
        XCTAssertEqual(try fixture.bytes("Notes/Ref.md"), Data(expected.utf8))
    }

    func testBulkDeleteAndUndoKeepBinaryAndExactTextAcrossLaunches() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let exact = Data("\u{FEFF}# Keep\r\n\r\n".utf8)
        try fixture.save("A.md", exact)
        try fixture.save("B.md", "Second")
        try fixture.save("Image.png", Data([0, 1, 0xFF]))
        let result = try await fixture.run(.bulk(paths: ["B.md", "A.md", "A.md"], action: .delete))
        XCTAssertEqual(result.deleted, ["A.md", "B.md"])
        XCTAssertTrue(fixture.exists("Image.png"))
        let relaunched = VaultOperations(root: fixture.root, home: fixture.home)
        _ = try await relaunched.undo()
        XCTAssertEqual(try fixture.bytes("A.md"), exact)
        XCTAssertEqual(try fixture.bytes("B.md"), Data("Second".utf8))
        _ = try await relaunched.redo()
        XCTAssertFalse(fixture.exists("A.md"))
    }
}
