import XCTest
@testable import TolariaCore

final class VaultReferenceIntegrityTests: XCTestCase {
    func testTypeRenameOnlyReplacesPrimaryItemAndPreservesOrderedSecondaryItems() throws {
        let definition = note("procedure.md", "---\ntype: Type\n---\n# Procedure")
        let instance = note("instance.md", """
        ---
        type: [Procedure, Secondary, "", "[[Unknown|Other]]", "A, B"]
        status: Draft
        ---
        Body.
        """)
        let notes = [definition, instance]
        let store = try inventory(notes)
        var draft = TypeDraft(name: "Procedure", definition: try XCTUnwrap(TypeDefinition(definition)))
        draft.name = "Playbook"
        let change = try TypeMutation.save(draft, in: notes, now: .distantFuture)
        let plan = try VaultOperationPlan(action: .editType(change), catalog: store, record: store.root)
        let edit = try XCTUnwrap(plan.edits.first { $0.path == instance.path })
        let revised = note(instance.path, try XCTUnwrap(String(data: edit.after, encoding: .utf8)))
        XCTAssertEqual(revised.property("type")?.items, ["Playbook", "Secondary", "", "[[Unknown|Other]]", "A, B"])
        XCTAssertTrue(revised.property("type")?.isList == true)
        XCTAssertEqual(revised.body, instance.body)
        XCTAssertEqual(revised.status, instance.status)
    }

    func testAliasNamedFolderWinsOverUnscopedPathOnEitherRename() throws {
        let root = note("A.md", "# Root")
        let folder = note("Lab/A.md", "# Folder")
        let ref = note("Ref.md", "[[Lab/A#topic|keep]] [[Lab/A.md]] [[A]]")
        let store = try inventory([root, folder, ref])
        let first = VaultLinkRewrite(catalog: store, moved: [root.path: "B.md"])
        XCTAssertEqual(try first.replacingLinks(in: ref), "[[Lab/A#topic|keep]] [[Lab/A.md]] [[B]]")
        let second = VaultLinkRewrite(catalog: store, moved: [folder.path: "Lab/Next.md"])
        XCTAssertEqual(try second.replacingLinks(in: ref), "[[Lab/Next#topic|keep]] [[Lab/Next]] [[A]]")
    }

    func testScopedLinksKeepAliasOnlyIfItStillResolvesToMovedTarget() throws {
        let root = note("A.md", "# Root")
        let ref = note("Ref.md", "[[lAb/A#section|Shown]]")
        let store = try inventory([root, ref])
        let first = VaultLinkRewrite(catalog: store, moved: [root.path: "New.md"])
        XCTAssertEqual(try first.replacingLinks(in: ref), "[[lAb/New#section|Shown]]")
        let other = note("Lab/New.md", "# Another")
        let next = try inventory([root, ref, other])
        let collision = VaultLinkRewrite(catalog: next, moved: [root.path: "New.md"])
        XCTAssertEqual(try collision.replacingLinks(in: ref), "[[New#section|Shown]]")
    }

    func testSelectingDoubleExtensionUsesUnambiguousFullPath() throws {
        let source = note("Source.md", "# Source")
        let shorter = note("A.md", "# First")
        let chosen = note("A.md.md", "# Second")
        let library = Library(notes: [source, shorter, chosen])
        let links = NeighborhoodLinks(library: library, workspaceAlias: "Lab")
        let editor = RelationshipEditor(source: source, links: links)
        let value = try editor.adding(chosen, for: "Related")
        let edited = note(source.path, try source.setting("Related", to: value))
        let reference = try XCTUnwrap(edited.property("Related")?.items?.first)
        XCTAssertEqual(reference, "[[A.md.md]]")
        XCTAssertEqual(links.resolve(reference)?.path, chosen.path)
        let next = RelationshipEditor(source: edited, links: links)
        XCTAssertThrowsError(try next.adding(chosen, for: "Related"))
        XCTAssertNoThrow(try next.adding(shorter, for: "Related"))
    }

    private func note(_ path: String, _ text: String) -> Note {
        Note(path: path, source: text, modified: .distantPast)
    }

    private func inventory(_ notes: [Note]) throws -> VaultOperationCatalog {
        let fixture = try VaultStorageFixture(self)
        let files = try notes.map { note in
            try fixture.write(note.source, to: "Documents/Local Vaults/desk/" + note.path)
            return VaultFile(path: note.path, source: note.source, modified: note.modified)
        }
        let folders = notes.contains { $0.path.hasPrefix("Lab/") } ? ["Lab"] : []
        let snapshot = VaultSnapshot(files: files, folders: folders)
        return try VaultOperationCatalog(snapshot, root: fixture.root, alias: "Lab")
    }
}
