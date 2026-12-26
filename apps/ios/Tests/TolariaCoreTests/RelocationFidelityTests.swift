import XCTest
@testable import TolariaCore

final class RelocationFidelityTests: XCTestCase {
    func testRenameEscapesOnlySingleQuotedValuesAndUndoRestoresOriginalBytes() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let original = "\u{FEFF}---\r\nrelation: '[[A]]'\r\nlinks: ['[[A]]', \"[[A]]\"] # here\r\n---\r\n[[A]]"
        try fixture.save("A.md", "# Hello")
        try fixture.save("B.md", original)
        try await fixture.run(.move(from: "A.md", to: "O'Brien.md"))
        let source = try await fixture.disk.read("B.md")
        let updated = Note(path: "B.md", source: source, modified: .distantPast)
        XCTAssertFalse(updated.invalidFrontmatter)
        XCTAssertEqual(updated.field("relation"), "[[O'Brien]]")
        XCTAssertEqual(updated.body, "[[O'Brien]]")
        XCTAssertTrue(source.contains("['[[O''Brien]]', \"[[O'Brien]]\"] # here"))
        _ = try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes("B.md"), Data(original.utf8))
    }

    func testImagesResolveAfterAMoveToADeeperFolder() {
        let assets = ["Images/A B.png"]
        let result = AssetReference.resolve("../../Images/A%20B.png", from: "Work/May/A.md", assets: assets)
        XCTAssertEqual(result?.path, assets.first)
        for target in ["../../../Images/A%20B.png", "%2e%2e/%2e%2e/Images/A%20B.png", "../.git/secret"] {
            XCTAssertNil(AssetReference.resolve(target, from: "Work/May/A.md", assets: assets))
        }
    }

    func testPreferTheRelativeFileWhenARootCopyAlsoExists() {
        let assets = ["Images/photo.png", "Plans/Images/photo.png"]
        let result = AssetReference.resolve("Images/photo.png", from: "Plans/Today.md", assets: assets)
        XCTAssertEqual(result?.path, assets.last)
    }
}
