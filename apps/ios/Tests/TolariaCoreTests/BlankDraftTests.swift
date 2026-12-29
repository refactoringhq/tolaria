import XCTest
@testable import TolariaCore

final class BlankDraftTests: XCTestCase {
    func testBlankHeadingIsIndependentOfTemplateWhitespaceAndLineEndings() throws {
        for template in ["", " ", "# ", "# \n", "\n# \n\n\n\n", "\r\n# \t\r\n"] {
            let note = try make(template)
            XCTAssertTrue(NoteFactory.isBlankDraftBody(note.body), template.debugDescription)
        }
        XCTAssertTrue(NoteFactory.isBlankDraftBody(""))
        XCTAssertTrue(NoteFactory.isBlankDraftBody("#"))
    }

    func testASecondHeadingOrAnyOtherContentKeepsTheDraft() throws {
        for template in ["# Trip", "# \n\n## Notes", "# \n\n# ", "[[Island]]", "- [ ] ", "# \n<!-- note -->", "🌊"] {
            let note = try make(template)
            XCTAssertFalse(NoteFactory.isBlankDraftBody(note.body), template.debugDescription)
        }
    }

    func testDiscardIsReversibleAndCannotRemoveAnExternalEdit() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let note = try make("\n# \n\n\n\n")
        XCTAssertEqual(note.body, "\n\n# \n\n\n\n")
        try fixture.save(note.path, note.source)
        let removed = try await fixture.operations.discard(note)
        XCTAssertEqual(removed.deleted, [note.path])
        XCTAssertFalse(fixture.exists(note.path))
        let restarted = VaultOperations(root: fixture.root, home: fixture.home)
        try await restarted.undo()
        XCTAssertEqual(try fixture.bytes(note.path), Data(note.source.utf8))
        let external = note.source + "External\n"
        try fixture.save(note.path, external)
        await expectVaultError { _ = try await restarted.discard(note) }
        XCTAssertEqual(try fixture.bytes(note.path), Data(external.utf8))
    }

    private func make(_ template: String) throws -> Note {
        let raw = "---\ntype: Type\ntemplate: " + (try NoteValue.quoted(template)) + "\n---\n\n# Note\n"
        let definition = Note(path: "note.md", source: raw, modified: .distantPast)
        return try NoteFactory.make(title: "", type: "Note", folder: nil, notes: [definition], now: .distantPast)
    }
}
