import XCTest
@testable import TolariaCore

final class MarkdownFileKindTests: XCTestCase {
    let path = "Notes/Legacy.MARKDOWN"

    func testLongExtensionOpensAsNoteAndNeverAsAnAsset() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "---\ntype: '[[Project.Markdown]]'\n---\n# Alpha")
        try fixture.save("example.mdx", "# Component")
        let snapshot = try await fixture.disk.snapshot()
        let catalog = try VaultOperationCatalog(snapshot, root: fixture.root, alias: nil)
        let note = try XCTUnwrap(catalog.note(path))
        XCTAssertEqual(note.type, "Project")
        XCTAssertEqual(snapshot.files.compactMap(FolderIndex.Resource.init).map(\.path), ["example.mdx"])
        XCTAssertNil(AssetReference(path))
        XCTAssertNil(catalog.note("example.mdx"))
        XCTAssertEqual(AssetReference("example.mdx")?.kind, .text)
        let library = Library(notes: [note])
        XCTAssertEqual(library.resolve("[[Notes/Legacy]]")?.path, path)
        XCTAssertEqual(library.resolve("[[Legacy]]")?.path, path)
        XCTAssertEqual(library.quickOpen("Legacy").first?.path, path)
    }

    func testAdditionalMobileTextExtensionsOpenAsLiteralFiles() {
        let files = ["Gemfile", "Procfile", "rakefile", "app.dockerfile", "app.editorconfig", "app.env",
                     "app.gitignore", "app.makefile", "app.mdx"]
        for file in files { XCTAssertEqual(AssetReference(file)?.kind, .text, file) }
        XCTAssertNil(AssetReference("secrets/.env"))
    }

    func testPlainTextMDXIsByteExactWhenAMarkdownReferenceChanges() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let bytes = Data("export const example = '[[A]]'\r\n".utf8)
        try fixture.save("A.md", "# A")
        try fixture.save("example.mdx", bytes)
        try fixture.save(path, "[[A]]\r\n")
        try await fixture.run(.move(from: "A.md", to: "B.md"))
        XCTAssertEqual(try fixture.bytes("example.mdx"), bytes)
        XCTAssertEqual(try fixture.bytes(path), Data("[[B]]\r\n".utf8))
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(path), Data("[[A]]\r\n".utf8))
        XCTAssertEqual(try fixture.bytes("example.mdx"), bytes)
    }

    func testRenameAndExplicitLinksPreserveExtensionAndAvoidShadowing() {
        let draft = NoteFilename(path, occupied: [path, "Notes/Taken.markdown"])
        XCTAssertEqual(draft.status, .same)
        XCTAssertEqual(draft.validate("Next"), .rename("Notes/Next.MARKDOWN"))
        XCTAssertEqual(draft.validate("Taken"), .collision)
        XCTAssertEqual(draft.validate("Next.md"), .rename("Notes/Next.md"))
        XCTAssertEqual(draft.validate(String(repeating: "a", count: 247)), .invalid)
        let long = Note(path: path, source: "# Alpha", modified: .distantPast)
        let short = Note(path: "Notes/Legacy.md", source: "# Beta", modified: .distantPast)
        let library = Library(notes: [long, short])
        XCTAssertEqual(library.resolve("[[Notes/Legacy]]")?.path, short.path)
        XCTAssertEqual(library.resolve("[[Notes/Legacy.MARKDOWN]]")?.path, long.path)
        XCTAssertEqual(TypeName("Project.markdown").name, "Project")
    }

    func testWikilinkSuggestionDoesNotOpenAShortExtensionSibling() throws {
        let short = Note(path: "Notes/Legacy.md", source: "# Beta", modified: .distantPast)
        let long = Note(path: path, source: "# Alpha", modified: .distantPast)
        let query = "[[Alph"
        let selection = NSRange(location: query.utf16.count, length: 0)
        let match = try XCTUnwrap(MarkdownCompletion(in: query, selection: selection))
        let notes = [short, long]
        let result = try XCTUnwrap(MarkdownCatalog(notes: notes).choices(for: match).first)
        XCTAssertEqual(Library(notes: notes).resolve(result.insertion)?.path, path)
    }

    func testCreatingASiblingCannotStealExistingUnqualifiedLinks() throws {
        let existing = Note(path: "legacy.MARKDOWN", source: "# Original", modified: .distantPast)
        let paths = CreationPaths([existing])
        XCTAssertThrowsError(try paths.destination(stem: "Legacy", folder: nil, unique: false))
        XCTAssertEqual(try paths.destination(stem: "Legacy", folder: nil, unique: true), "legacy-2.md")
        let name = NoteFilename("start.md", occupied: ["start.md", existing.path])
        XCTAssertEqual(name.validate("legacy"), .collision)
        let link = TypeTarget(label: existing.title, path: existing.path).link
        XCTAssertEqual(link, "[[legacy.MARKDOWN]]")
    }

    func testRenamingATypePreservesItsLongExtension() throws {
        let definition = Note(path: "stage.markdown", source: "---\ntype: Type\n---\n# Stage\n", modified: .distantPast)
        var draft = try TypeDraft(name: "Stage", definition: XCTUnwrap(TypeDefinition(definition)))
        draft.name = "Phase"
        XCTAssertEqual(try draft.edited(in: [definition], now: .distantFuture).path, "phase.markdown")
    }

    func testDeferredEditReplaysAndUndoesAtOriginalLongPath() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "Before")
        try await fixture.disk.deferWrite(path: path, original: "Before", text: "After", session: UUID())
        let vault = Vault(id: "desk", label: "Desk", alias: nil, root: fixture.root, repositoryURL: nil)
        let opened = try await VaultOpening.read(vault, home: fixture.home)
        XCTAssertEqual(opened.snapshot.files.map(\.path), [path])
        XCTAssertEqual(try fixture.bytes(path), Data("After".utf8))
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(path), Data("Before".utf8))
    }
}
