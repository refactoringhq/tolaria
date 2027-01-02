import XCTest
@testable import TolariaCore

final class FolderLinkRewriteTests: XCTestCase {
    func testMovingAnUnrelatedFolderCannotCaptureAPartialPath() throws {
        let text = "[[Roadmap/Guide#Part|Read]] [[Roadmap/Guide]]"
        let archive = "Archive/Roadmap/Guide.md"
        let index = note("Index.md", text)
        let notes = [index, note(archive), note("Work/Guide.md")]
        let origin = Library(notes: notes)
        let original = try destinations(in: text, library: origin)
        XCTAssertEqual(original.map(\.note.path), [archive, archive])
        let impact = FolderMoveImpact(source: "Work", destination: "Roadmap")
        XCTAssertEqual(try impact.rewrittenNotes(in: origin, assets: [], alias: nil), [index.path])
        let result = try rewrite(notes, moving: ["Work/Guide.md": "Roadmap/Guide.md"])
        XCTAssertEqual(result, "[[Archive/Roadmap/Guide#Part|Read]] [[Archive/Roadmap/Guide]]")
        let next = Library(notes: [index, note(archive), note("Roadmap/Guide.md")])
        let actual = try destinations(in: result, library: next)
        XCTAssertEqual(actual.map(\.note.path), [archive, archive])
        XCTAssertEqual(actual.map(\.fragment), ["Part", nil])
    }

    func testEscapedFolderNameKeepsWikiHeadingAndAliasAsOneToken() throws {
        let text = "[[Work/Guide#Part|Read]]"
        let path = "Docs [2026]/Guide.md"
        let before = [note("Index.md", text), note("Work/Guide.md")]
        let changed = try rewrite(before, moving: ["Work/Guide.md": path])
        let notes = [note("Index.md", changed), note(path)]
        let links = try destinations(in: changed, library: Library(notes: notes))
        XCTAssertEqual(links.map(\.note.path), [path])
        XCTAssertEqual(links.map(\.fragment), ["Part"])
        XCTAssertEqual(ReadingInline.parse(changed).map(\.label), ["Read"])
        XCTAssertEqual(try rewrite(notes, moving: [path: "Work/Guide.md"]), text)
    }

    func testMovingAndRestoringWikiImageEscapesHashesBracketsAndPercent() throws {
        let text = "![[Work/photo.png]]"
        for folder in ["Docs #2", "Docs [2026]", "100% #1"] {
            let path = folder + "/photo.png"
            let changed = try rewrite([note("Index.md", text)], moving: ["Work/photo.png": path])
            let tokens = MarkdownSyntax.tokens(in: changed).filter { $0.kind == .link }
            XCTAssertEqual(tokens.count, 1, folder)
            let item = try XCTUnwrap(tokens.first)
            XCTAssertTrue(item.isWikilink(in: changed as NSString))
            let link = try XCTUnwrap(item.target).navigationTarget(wiki: true)
            let resolved = AssetReference.resolve(link, from: "Index.md", assets: [path])
            XCTAssertEqual(resolved?.path, path, folder)
            let returned = try rewrite([note("Index.md", changed)], moving: [path: "Work/photo.png"])
            XCTAssertEqual(returned, text, folder)
        }
    }

    func testUnrepresentableAssetDestinationAbortsThePreviewAndMove() {
        let index = note("Index.md", "![[Work/photo.png]]")
        let impact = FolderMoveImpact(source: "Work", destination: "Bad%00")
        XCTAssertThrowsError(try impact.rewrittenNotes(in: Library(notes: [index]), assets: ["Work/photo.png"],
                                                      alias: nil))
        XCTAssertThrowsError(try rewrite([index], moving: ["Work/photo.png": "Bad%00/photo.png"]))
    }

    func testAnEncodedLookingNoteNameTakesPrecedenceOverAnUnrelatedDecodedNote() throws {
        let text = "[[Docs %232/Guide.md#Part|Read]]"
        let paths = [note("Docs %232/Guide.md"), note("Docs #2/Guide.md"), note("Index.md", text)]
        let library = Library(notes: paths)
        let link = try XCTUnwrap(destinations(in: text, library: library).first)
        XCTAssertEqual(link.note.path, paths[0].path)
        let impact = FolderMoveImpact(source: "Docs #2", destination: "Next")
        XCTAssertTrue(try impact.rewrittenNotes(in: library, assets: [], alias: nil).isEmpty)
    }

    private func rewrite(_ notes: [Note], moving: [String: String]) throws -> String {
        let paths = Set(notes.map(\.path)).union(moving.keys)
        let rewrite = VaultLinkRewrite(library: Library(notes: notes), filePaths: paths, alias: nil, moved: moving)
        let edits = try rewrite.edits()
        let revision = try XCTUnwrap(edits.first { $0.oldPath == "Index.md" })
        return try XCTUnwrap(String(data: revision.after, encoding: .utf8))
    }

    private func destinations(in text: String, library: Library) throws -> [DocumentDestination] {
        let links = NeighborhoodLinks(library: library, workspaceAlias: nil)
        return try ReadingInline.parse(text).compactMap(\.navigationTarget).map {
            try XCTUnwrap(links.destinationForReading($0, from: "Index.md"))
        }
    }

    private func note(_ path: String, _ text: String = "# Guide\n## Part") -> Note {
        Note(path: path, source: text, modified: .distantPast)
    }
}
