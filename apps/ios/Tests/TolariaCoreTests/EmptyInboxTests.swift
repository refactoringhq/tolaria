import XCTest
@testable import TolariaCore

final class EmptyInboxTests: XCTestCase {
    func testConfiguredTemplatesDoNotCountAsFirstNote() throws {
        let definitions = [
            note("Meeting", "type: Type\ntemplate: '## Agenda'\n_order: 2"),
            note("Hidden", "type: Type\nvisible: false\ntemplate: 'Secret'"),
            note("Blank", "type: Type\ntemplate: '  '"),
            note("Ideas", "type: Type\n_template: '## Details'\n_order: 1")
        ]
        XCTAssertTrue(Library(notes: []).awaitingFirstNote)
        XCTAssertTrue(Library(notes: definitions).awaitingFirstNote)
        let templates = TypeCollection(notes: definitions).templates
        XCTAssertEqual(templates.map(\.name), ["Ideas", "Meeting"])
        let chosen = try XCTUnwrap(templates.last)
        let draft = try NoteFactory.make(title: "", type: chosen.name, folder: nil,
                                         notes: definitions, now: .distantPast)
        XCTAssertTrue(draft.body.contains("## Agenda"))
        XCTAssertFalse(Library(notes: definitions + [draft]).awaitingFirstNote)
    }

    func testFiledOrArchivedNotesSuppressFirstNoteInvitation() {
        for state in ["_organized: true", "_archived: true"] {
            let item = note("Existing", state)
            XCTAssertFalse(item.inInbox)
            XCTAssertFalse(Library(notes: [item]).awaitingFirstNote)
        }
    }

    private func note(_ title: String, _ header: String) -> Note {
        Note(path: title + ".md", source: "---\n\(header)\n---\n# \(title)\n", modified: .distantPast)
    }
}
