import XCTest
@testable import TolariaCore

final class TypeMutationTests: XCTestCase {
    let source = "---\r\ntype: Type\r\n_sidebar_label: Procedures\r\n---\r\n\r\n# Procedure\r\n\r\nRead [[Procedure]]."

    func testRenamePlansOneMoveAndRetargetsNotesSchemasAndLinks() throws {
        let documents = [
            note("procedure.md", source),
            note("current.md", "---\ntype: Procedure\n---\n# Current\n[[Procedure|the guide]]"),
            note("old.md", "---\nis_a: '[[Procedure]]'\n_archived: true\n---\n[[procedure]]"),
            note("release.md", "---\ntype: Type\nMentored by: '[[Procedure]]'\n---\n# Release"),
            note("untouched.md", "# No links here")
        ]
        let catalog = try inventory(documents)
        var draft = try makeDraft(documents[0])
        draft.name = "Playbook"
        draft.icon = "rocket"
        let change = try TypeMutation.save(draft, in: documents, now: .distantFuture)
        let plan = try VaultOperationPlan(action: .editType(change), catalog: catalog, record: catalog.root)
        XCTAssertEqual(plan.moved, ["procedure.md": "playbook.md"])
        XCTAssertEqual(plan.transfers.count, 1)
        XCTAssertEqual(plan.edits.count, 4)
        let revised = try edits(plan)
        let definition = try XCTUnwrap(revised["playbook.md"].flatMap(TypeDefinition.init))
        XCTAssertEqual(definition.name, "Playbook")
        XCTAssertEqual(definition.icon, "rocket")
        XCTAssertNil(definition.label)
        XCTAssertTrue(definition.note.source.contains("# Playbook\r\n\r\nRead [[playbook]]."))
        XCTAssertEqual(revised["current.md"]?.type, "Playbook")
        XCTAssertEqual(revised["old.md"]?.type, "Playbook")
        XCTAssertEqual(revised["old.md"]?.archived, true)
        XCTAssertTrue(revised["current.md"]?.body.contains("[[playbook|the guide]]") == true)
        XCTAssertEqual(revised["release.md"]?.field("Mentored by"), "[[playbook]]")
        XCTAssertNil(revised["untouched.md"])
    }

    func testRenameUpdatesOnlyScalarRelationshipTargetsInTypeDefinitions() throws {
        let original = "---\ntype: Type\nhas: Procedure\n_sidebar_label: Guides\n---\n# Procedure"
        let definition = note("procedure.md", original)
        let related = note("release.md", """
        ---
        type: Type
        has_child: Procedure # keep
        belongs-to: procedure
        related_to: Another
        has_group: [Procedure]
        has_nested: {key: Procedure}
        Audience: Procedure
        Owner: '[[Procedure|Guide]]'
        ---
        # Release
        Procedure
        """)
        let ordinary = note("ordinary.md", "---\nhas: Procedure\n---\n# Example")
        let documents = [definition, related, ordinary]
        let catalog = try inventory(documents)
        var draft = try makeDraft(definition)
        draft.name = "Playbook"
        let change = try TypeMutation.save(draft, in: documents, now: .distantFuture)
        let plan = try VaultOperationPlan(action: .editType(change), catalog: catalog, record: catalog.root)
        let revised = try edits(plan)
        XCTAssertEqual(revised["playbook.md"]?.field("has"), "Playbook")
        XCTAssertEqual(revised["playbook.md"].flatMap(TypeDefinition.init)?.label, "Guides")
        let release = try XCTUnwrap(revised["release.md"])
        XCTAssertEqual(release.field("has_child"), "Playbook")
        XCTAssertTrue(release.source.contains("# keep"))
        XCTAssertEqual(release.field("belongs-to"), "Playbook")
        XCTAssertEqual(release.field("related_to"), "Another")
        XCTAssertTrue(release.source.contains("has_group: [Procedure]"))
        XCTAssertTrue(release.source.contains("has_nested: {key: Procedure}"))
        XCTAssertEqual(release.field("Audience"), "Procedure")
        XCTAssertEqual(release.field("Owner"), "[[playbook|Guide]]")
        XCTAssertEqual(release.body, related.body)
        XCTAssertNil(revised["ordinary.md"])
    }

    func testRejectsSlugCollisionsIncludingOrdinaryFilesAndStaleDefinition() throws {
        let original = note("procedure.md", source)
        var draft = try makeDraft(original)
        draft.name = "Field Guide"
        let duplicate = note("other.md", "---\ntype: Type\n---\n# Field-Guide")
        XCTAssertThrowsError(try draft.edited(in: [original, duplicate], now: .distantFuture))
        let ordinary = note("Field-Guide.md", "# Existing note")
        XCTAssertThrowsError(try draft.edited(in: [original, ordinary], now: .distantFuture))
        let changed = note(original.path, original.source + "External")
        XCTAssertThrowsError(try TypeMutation.save(draft, in: [changed], now: .distantFuture))
        draft.name = ""
        XCTAssertThrowsError(try draft.edited(in: [original], now: .distantFuture))
    }

    func testReorderAssignsDenseIndicesWithoutRewritingHiddenDefinitions() throws {
        let entries = [note("procedure.md", source),
                       note("release.md", "---\ntype: Type\n_order: 7\n---\n# Release"),
                       note("hidden.md", "---\ntype: Type\nvisible: false\n---\n# Hidden")]
        let catalog = try inventory(entries)
        let sorted = TypeCollection(notes: entries)
        let move = try TypeMutation.move("Procedure", offset: -1, sections: sorted.visible, notes: entries)
        let plan = try VaultOperationPlan(action: .editType(move), catalog: catalog, record: catalog.root)
        let revised = try edits(plan)
        XCTAssertEqual(revised["procedure.md"].flatMap(TypeDefinition.init)?.order, 0)
        XCTAssertEqual(revised["release.md"].flatMap(TypeDefinition.init)?.order, 1)
        XCTAssertNil(revised["hidden.md"])
        XCTAssertThrowsError(try TypeMutation.move("Procedure", offset: 1, sections: sorted.visible, notes: entries))
    }

    func testMovingAnImplicitSectionDownPersistsBothSidesOfTheSwap() throws {
        let notes = ["Book", "Movie", "Song"].map { note("\($0)-item.md", "---\ntype: \($0)\n---") }
        let catalog = try inventory(notes)
        let sections = TypeCollection(notes: notes).visible
        let change = try TypeMutation.move("Book", offset: 1, sections: sections, notes: notes)
        let plan = try VaultOperationPlan(action: .editType(change), catalog: catalog, record: catalog.root)
        XCTAssertEqual(plan.created, ["movie.md", "book.md"])
    }

    func testMissingDefinitionUsesRecoverableCreationAndKeepsAssignments() throws {
        let existing = note("instance.md", "---\ntype: Task\n---\n# Existing")
        let catalog = try inventory([existing])
        let draft = TypeDraft(name: "Task")
        let change = try TypeMutation.save(draft, in: [existing], now: .distantFuture)
        let plan = try VaultOperationPlan(action: .editType(change), catalog: catalog, record: catalog.root)
        XCTAssertEqual(plan.created, ["task.md"])
        XCTAssertEqual(plan.transfers.count, 1)
        XCTAssertTrue(plan.edits.isEmpty)
    }

    private func note(_ path: String, _ text: String) -> Note {
        Note(path: path, source: text, modified: .distantPast)
    }

    private func makeDraft(_ note: Note) throws -> TypeDraft {
        let definition = try XCTUnwrap(TypeDefinition(note))
        return TypeDraft(name: definition.name, definition: definition)
    }

    private func inventory(_ notes: [Note]) throws -> VaultOperationCatalog {
        let fixture = try VaultStorageFixture(self)
        let files = try notes.map { note in
            try fixture.write(note.source, to: "Documents/Local Vaults/desk/" + note.path)
            return VaultFile(path: note.path, source: note.source, modified: note.modified)
        }
        let snapshot = VaultSnapshot(files: files, folders: [])
        return try VaultOperationCatalog(snapshot, root: fixture.root, alias: nil)
    }

    private func edits(_ plan: VaultOperationPlan) throws -> [String: Note] {
        var result = [String: Note]()
        for revision in plan.edits {
            let text = try XCTUnwrap(String(data: revision.after, encoding: .utf8))
            result[revision.path] = note(revision.path, text)
        }
        return result
    }
}
