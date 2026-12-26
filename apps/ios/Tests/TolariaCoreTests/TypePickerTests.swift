import XCTest
@testable import TolariaCore

final class TypePickerTests: XCTestCase {
    func testSwitchingPrimaryTypeRetainsSecondaryTypesAndUndoRestoresOriginalBytes() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let source = "---\r\ntype: [Task, 'Next, item', '[[Book]]']\r\n---\r\n# Example\r\n"
        try fixture.save("File.md", source)
        let note = Note(path: "File.md", source: source, modified: Date())
        try await fixture.run(.updatePrimaryType(note, to: "Book club"))
        let updated = try XCTUnwrap(String(data: fixture.bytes("File.md"), encoding: .utf8))
        let current = Note(path: "File.md", source: updated, modified: Date())
        XCTAssertEqual(current.property("type")?.items, ["Book club", "Next, item", "[[Book]]"])
        XCTAssertEqual(current.body, note.body)
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes("File.md"), Data(source.utf8))
    }
}
