import XCTest
@testable import TolariaCore

final class NoteFilenameTests: XCTestCase {
    private let path = "Notes/old.md"

    func testManualNameKeepsLiteralCaseAndStaysInsideItsFolder() {
        let name = NoteFilename(path, occupied: [path, "Elsewhere/Chapter 2.md"])
        XCTAssertEqual(name.value, "old.md")
        XCTAssertEqual(name.validate("  Chapter 2.MD  "), .rename("Notes/Chapter 2.md"))
        XCTAssertEqual(name.validate("Draft.2"), .rename("Notes/Draft.2.md"))
        XCTAssertEqual(name.validate("OLD"), .same)
        XCTAssertEqual(NoteFilename("A.md", occupied: []).validate("B"), .rename("B.md"))
    }

    func testUnsafeNamesAndCaseInsensitiveCollisionsAreRejected() {
        let name = NoteFilename(path, occupied: ["Notes/Busy.md", "notes/FOLDER.md"])
        let invalid = [
            "", "   ", ".md", ".hidden.md", "broken..md", "..", "/", "a/b", "a\\b", "../note",
            "CON", "con.foo.md", "LPT9", "NUL", "a:b", "a\nb", String(repeating: "東", count: 85)
        ]
        for value in invalid { XCTAssertEqual(name.validate(value), .invalid, value) }
        XCTAssertEqual(name.validate("busy"), .collision)
        XCTAssertEqual(name.validate("Folder.md"), .collision)
    }

    func testTitleUsesSharedUnicodeSlugAndChecksDestination() {
        let name = NoteFilename(path, occupied: ["Notes/déjà-vu.md"])
        XCTAssertEqual(name.fromTitle("東京都: Café #１"), .rename("Notes/東京都-café-1.md"))
        XCTAssertEqual(name.fromTitle("Déjà Vu"), .collision)
        XCTAssertEqual(name.fromTitle("Old!"), .same)
        XCTAssertEqual(name.fromTitle("CON"), .invalid)
    }

    func testRenameAndUndoLeaveHeadingAndFrontmatterByteExact() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let source = "---\r\ntype: Note # keep\r\n---\r\n# Original title\r\n"
        try fixture.save(path, source)
        try fixture.save("Ref.md", "[[Notes/old|My note]]\n")
        let name = NoteFilename(path, occupied: ["Ref.md"])
        let destination = try XCTUnwrap(name.validate("Draft").destination)
        let change = try await fixture.run(.move(from: path, to: destination))
        XCTAssertEqual(change.moved[path], "Notes/Draft.md")
        XCTAssertEqual(try fixture.bytes(destination), Data(source.utf8))
        XCTAssertEqual(try fixture.bytes("Ref.md"), Data("[[Notes/Draft|My note]]\n".utf8))
        _ = try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(path), Data(source.utf8))
        XCTAssertEqual(try fixture.bytes("Ref.md"), Data("[[Notes/old|My note]]\n".utf8))
    }

    func testExplicitFolderCreationKeepsTheChosenDirectoryAndAvoidsClobbering() throws {
        let clock = Date(timeIntervalSince1970: 12)
        let folder = "Projects/Deep"
        let first = try NoteFactory.make(title: "", type: "Note", folder: folder, notes: [], now: clock)
        let second = try NoteFactory.make(title: "", type: "Note", folder: folder, notes: [first], now: clock)
        XCTAssertEqual(first.path, "Projects/Deep/untitled-note-12.md")
        XCTAssertEqual(second.path, "Projects/Deep/untitled-note-12-2.md")
    }
}
