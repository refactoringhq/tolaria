import XCTest
@testable import TolariaCore

final class MarkdownShadowTests: XCTestCase {
    private let index = "New/Index.md"

    func testMovingAnUnrelatedFileDoesNotCaptureTheRootNote() throws {
        let text = "[A](A.md) [Read](<A.md#Next%20steps> \"Caption\")"
        let source = note(index, text)
        let root = note("A.md", "# Root\n## Next steps")
        let notes = [root, source, note("Old/A.md", "# Other")]
        let before = Library(notes: notes)
        let after = Library(notes: [root, source, note("New/A.md", "# Other")])
        XCTAssertEqual(try targets(text, in: before), ["A.md", "A.md"])
        XCTAssertEqual(try targets(text, in: after), ["New/A.md", "New/A.md"])
        let impact = FolderMoveImpact(source: "Old", destination: "New")
        XCTAssertEqual(try impact.rewrittenNotes(in: before, assets: [], alias: nil), [index])
        let updated = try rewrite(source, notes: notes, moved: ["Old/A.md": "New/A.md"])
        XCTAssertEqual(updated, "[A](../A.md) [Read](<../A.md#Next%20steps> \"Caption\")")
        XCTAssertEqual(try targets(updated, in: after), ["A.md", "A.md"])
    }

    func testRequalifiesOnlyShadowedEncodedDestinationsAndKeepsQueriesAndTitles() throws {
        let raw = "![Photo](My%20%231.png?width=50#detail 'Alt') ![](My%20%231.png)"
        let stable = "[Guide](../A.md) [Web](https://example.com/A.md) `[A](A.md)`"
        let source = note(index, raw + "\r\n" + stable)
        let files = ["My #1.png", "Old/My #1.png"]
        let moves = ["Old/My #1.png": "New/My #1.png", "Old/A.md": "New/A.md"]
        let notes = [source, note("A.md"), note("Old/A.md")]
        let updated = try rewrite(source, notes: notes, assets: files, moved: moves)
        XCTAssertEqual(updated, raw.replacingOccurrences(of: "My%", with: "../My%") + "\r\n" + stable)
        let target = try XCTUnwrap(ReadingInline.parse(updated).first?.image?.target)
        let resolved = AssetReference.resolve(target, from: index, assets: ["My #1.png", "New/My #1.png"])
        XCTAssertEqual(resolved?.path, "My #1.png")
    }

    func testStableRootAndPortableAttachmentPathsKeepTheirOriginalBytes() throws {
        let raw = "[A](A.md) ![Logo](attachments/mark.png) [Other](unresolved.md)\r\n"
        let source = note(index, raw)
        let assets = ["attachments/mark.png", "Old/mark.png"]
        let notes = [source, note("A.md"), note("Old/A.md")]
        let moves = ["Old/A.md": "Elsewhere/A.md", "Old/mark.png": "New/attachments/mark.png"]
        XCTAssertEqual(try rewrite(source, notes: notes, assets: assets, moved: moves), raw)
    }

    func testNewPortableRootAttachmentCannotStealAFolderLocalPicture() throws {
        let source = note(index, "![](attachments/plot.png)")
        let assets = ["New/attachments/plot.png", "Old/plot.png"]
        let updated = try rewrite(source, notes: [source], assets: assets,
                                  moved: ["Old/plot.png": "attachments/plot.png"])
        XCTAssertEqual(updated, "![](./attachments/plot.png)")
    }

    func testAnExactPathCannotTakeOverAnExistingTitleLink() throws {
        let source = note(index, "[Read](Roadmap#Part)")
        let plan = note("Work/Plan.md", "# Roadmap")
        let notes = [source, plan, note("Old/Other.md", "# Other")]
        let updated = try rewrite(source, notes: notes, moved: ["Old/Other.md": "Roadmap.md"])
        XCTAssertEqual(try targets(source.source, in: Library(notes: notes)), [plan.path])
        XCTAssertEqual(updated, "[Read](../Work/Plan.md#Part)")
        let projected = Library(notes: [source, plan, note("Roadmap.md", "# Other")])
        XCTAssertEqual(try targets(updated, in: projected), [plan.path])
    }

    func testUnrepresentableReplacementStopsThePlan() {
        let source = note(index, "![Photo](photo.png)")
        XCTAssertThrowsError(try rewrite(source, notes: [source], assets: ["photo.png"],
                                         moved: ["photo.png": "Bad%00/photo.png"]))
    }

    func testNewMarkdownNameDoesNotStealLocalAssetOrRewriteTheImageEmbed() throws {
        let source = note(index, "[Open](plot.png) ![Plot](plot.png)")
        let notes = [source, note("Old/Other.md", "# Other")]
        let change = ["Old/Other.md": "plot.png.md"]
        let updated = try rewrite(source, notes: notes, assets: ["New/plot.png"], moved: change)
        XCTAssertEqual(updated, "[Open](./plot.png) ![Plot](plot.png)")
        let projected = Library(notes: [source, note("plot.png.md", "# Other")])
        let links = NeighborhoodLinks(library: projected, workspaceAlias: nil)
        XCTAssertNotNil(links.destinationForReading("plot.png", from: index))
        XCTAssertNil(links.destinationForReading("./plot.png", from: index))
        XCTAssertEqual(AssetReference.resolve("./plot.png", from: index, assets: ["New/plot.png"])?.path,
                       "New/plot.png")
    }

    private func rewrite(_ note: Note, notes: [Note], assets: [String] = [], moved: [String: String]) throws -> String {
        let paths = Set(notes.map(\.path)).union(assets)
        let rewrite = VaultLinkRewrite(library: Library(notes: notes), filePaths: paths, alias: nil, moved: moved)
        return try rewrite.replacingLinks(in: note)
    }

    private func targets(_ text: String, in library: Library) throws -> [String] {
        let links = NeighborhoodLinks(library: library, workspaceAlias: nil)
        return try ReadingInline.parse(text).compactMap(\.navigationTarget).map {
            try XCTUnwrap(links.destinationForReading($0, from: index)).note.path
        }
    }

    private func note(_ path: String, _ text: String = "") -> Note {
        Note(path: path, source: text, modified: .distantPast)
    }

    func testMoveAndUndoRestoreTheExactOriginalSpelling() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let original = "\u{FEFF}# Index\r\n[A](A.md#Part)\r\n"
        try fixture.save(index, original)
        try fixture.save("A.md", "# Root")
        try fixture.save("Old/A.md", "# Other")
        try await fixture.run(.move(from: "Old/A.md", to: "New/A.md"))
        XCTAssertEqual(try fixture.bytes(index), Data("\u{FEFF}# Index\r\n[A](../A.md#Part)\r\n".utf8))
        XCTAssertEqual(try fixture.bytes("A.md"), Data("# Root".utf8))
        XCTAssertEqual(try fixture.bytes("New/A.md"), Data("# Other".utf8))
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(index), Data(original.utf8))
        XCTAssertEqual(try fixture.bytes("Old/A.md"), Data("# Other".utf8))
    }
}
