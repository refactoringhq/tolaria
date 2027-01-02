import XCTest
@testable import TolariaCore

final class MarkdownRetargetTests: XCTestCase {
    func testOnlyTheDestinationChangesWhenTheLabelContainsEscapesAndTheURLHasATitle() throws {
        let before = "🌿\r\n[Keep \\*Quotes\\*](<Old.md#First%20Steps> \"Title\")\r\n"
        let draft = try XCTUnwrap(MarkdownLinkDraft(before, selection: (before as NSString).range(of: "Old")))
        let change = try XCTUnwrap(draft.edit(in: before, label: draft.label, destination: "New.md#First%20Steps"))
        let expected = before.replacingOccurrences(of: "Old", with: "New")
        XCTAssertEqual(Data(change.applying(to: before).utf8), Data(expected.utf8))
    }

    func testWikilinkPickerKeepsHeadingAndAliasAcrossFilenameCollisions() throws {
        let before = "🪁 [[Old#Part%20Two|Alias 👋🏽]]\r\n"
        let paths = ["Old.md", "Docs/New.md", "Docs/New#Part%20Two.md"]
        let after = try retarget(before, selecting: "Old", to: paths[1], in: context(paths))
        XCTAssertEqual(after, "🪁 [[Docs/New.md#Part%20Two|Alias 👋🏽]]\r\n")
    }

    func testHashInLiteralFilenameIsNotACopiedHeading() throws {
        let paths = ["Old#Part.md", "New.md"]
        let after = try retarget("[[Old#Part]]", selecting: "Old", to: paths[1], in: context(paths))
        XCTAssertEqual(after, "[[New]]")
    }

    func testMarkdownTargetUsesRealRelativePathWithExactHeadingAliasAndTitle() throws {
        let paths = ["Folder/Old.md", "New [2]#.md", "Folder/New [2]#.md"]
        let original = "[Old.md](<Old.md#Part%20two> \"Keep\")"
        let after = try retarget(original, selecting: "Old", to: paths[1], in: context(paths))
        XCTAssertEqual(after, "[Old.md](<../New%20%5B2%5D%23.md#Part%20two> \"Keep\")")
    }

    func testColonInMarkdownHeadingIsNotInterpretedAsAURLScheme() throws {
        let before = "[Read](Old.md#Part:%20Two)"
        let after = try retarget(before, selecting: "Read", to: "Folder/New.md", in: context(["Folder/New.md"]))
        XCTAssertEqual(after, "[Read](./New.md#Part:%20Two)")
    }

    func testColonInReopenedHeadingKeepsActionsAndLabelOnlyEdits() throws {
        for source in ["[Read](./New.md#Part:%20Two)", "[[New#Part:%20Two|Read]]", "[Read](#Part:%20Two)"] {
            let selected = (source as NSString).range(of: "Read")
            let link = try XCTUnwrap(MarkdownLinkDraft(source, selection: selected))
            XCTAssertEqual(link.actionTarget(from: "Folder/Index.md"), link.destination)
            let fields = MarkdownLinkDraft.LinkFields(label: "Keep", destination: link.destination, mode: link.mode)
            XCTAssertTrue(link.canEdit(fields))
            let edit = try XCTUnwrap(link.edit(in: source, fields: fields))
            let after = edit.applying(to: source)
            XCTAssertEqual(Data(after.utf8), Data(source.replacingOccurrences(of: "Read", with: "Keep").utf8))
            let reopened = try XCTUnwrap(MarkdownLinkDraft.source(after, selection: edit.selection))
            XCTAssertEqual(reopened.actionTarget, link.destination)
        }
    }

    func testHeadingDoesNotHideSchemesUnsafePathsOrControlCharacters() throws {
        let paths = ["javascript:alert#Part:1", "file:///tmp/x#Part:1", "javascript%3Aalert#Part:1",
                     "file%23name%3Avalue#Part:1", "%2Foutside#Part:1", "../x#Part:1", "./..#Part:1",
                     "New.md#Part:%0A", "New.md#Part:%5C"]
        for path in paths {
            let source = "[Read](\(path))"
            let draft = try XCTUnwrap(MarkdownLinkDraft(source, selection: (source as NSString).range(of: "Read")))
            XCTAssertNil(draft.actionTarget, path)
            XCTAssertNil(draft.edit(in: source, label: "Keep", destination: path), path)
        }
        let web = "[Read](https://example.org/#Part:1)"
        let external = try XCTUnwrap(MarkdownLinkDraft(web, selection: (web as NSString).range(of: "Read")))
        XCTAssertEqual(external.actionTarget, "https://example.org/#Part:1")
        XCTAssertEqual(external.mode, .web)
    }

    func testTableKeepsEscapesAndSurroundingCellsWhenRetargeting() throws {
        let before = "A|B\n---|---\nX|[[Old#Part\\|A\\|B]]"
        let after = try retarget(before, selecting: "Old", to: "New.md", in: context(["New.md"]))
        XCTAssertEqual(after, before.replacingOccurrences(of: "Old", with: "New"))
    }

    func testPickerMatchesFolderOrAliasEvenWithEmptyInputAndExcludesArchive() {
        let person = Note(path: "Work/Plan.md", source: "---\naliases: [Outline]\n---\n# Guide", modified: .distantPast)
        let old = Note(path: "Old.md", source: "---\n_archived: true\n---\n# Outline", modified: .distantPast)
        let catalog = MarkdownCatalog(notes: [old, person])
        for term in ["", "Guide", "outline", "Work/Plan"] {
            XCTAssertEqual(catalog.linkPaths(matching: term), [person.path])
        }
    }

    func testSourceModeProtectsHeaderCodeAndUnclosedDrafts() throws {
        let text = "---\r\ntitle: '[[Header]]'\r\n---\r\n[[Body]]\r\n`[[Code]]`"
        func draft(_ part: String) -> MarkdownLinkDraft? {
            MarkdownLinkDraft.source(text, selection: (text as NSString).range(of: part))
        }
        XCTAssertNil(draft("Header"))
        XCTAssertNil(draft("Code"))
        let body = try XCTUnwrap(draft("Body"))
        let edit = try XCTUnwrap(body.edit(in: text, label: "Read", destination: "Body"))
        XCTAssertEqual(edit.applying(to: text), text.replacingOccurrences(of: "Body", with: "Body|Read"))
        let unclosed = "---\n[[Old]]"
        XCTAssertNil(MarkdownLinkDraft.source(unclosed, selection: (unclosed as NSString).range(of: "Old")))
    }

    func testPickedRelativeTargetSupportsOpeningAndAliasEditsOnlyInsideTheVault() throws {
        let path = "Guide.md"
        let target = "../Guide.md#Part"
        let before = "[Read](\(target))"
        let draft = try XCTUnwrap(MarkdownLinkDraft(before, selection: (before as NSString).range(of: "Read")))
        XCTAssertEqual(draft.actionTarget(from: "Folder/Index.md"), target)
        XCTAssertNil(draft.actionTarget(from: "Index.md"))
        let links = context([path])
        let picked = try XCTUnwrap(MarkdownNoteTarget.relative(target, from: "Folder/Index.md", in: links))
        let fields = MarkdownLinkDraft.LinkFields(label: "Keep", destination: target, mode: .note, selected: picked)
        let edit = try XCTUnwrap(draft.edit(in: before, fields: fields))
        XCTAssertEqual(edit.applying(to: before), "[Keep](\(target))")
        XCTAssertNil(MarkdownNoteTarget.relative(target, from: "Index.md", in: links))
        XCTAssertNil(MarkdownNoteTarget.relative(target, from: "Folder/Index.md", in: context([])))
    }

    func testChoiceRefusesDeletedOrShadowedNotesAndStaleDocuments() throws {
        let before = "[[Old#Part|Read]]"
        let draft = try XCTUnwrap(MarkdownLinkDraft(before, selection: (before as NSString).range(of: "Old")))
        let target = try XCTUnwrap(MarkdownNoteTarget(path: "New.md", source: "Folder/Index.md",
                                                     wiki: true, suffix: "#Part", in: context(["New.md"])))
        XCTAssertFalse(target.matches(context([])))
        XCTAssertFalse(target.matches(context(["New.md", "New#Part.md"])))
        var fields = MarkdownLinkDraft.LinkFields(label: draft.label, destination: target.destination)
        fields.selected = target
        XCTAssertNil(draft.edit(in: before + "!", fields: fields))
    }

    func testWebConversionNeverAddsWebSchemeToLocalMarkdownDestinations() throws {
        let before = "[Read](https://example.org#Ignore)"
        let after = try retarget(before, selecting: "Read", to: "Folder/Guide.md", in: context(["Folder/Guide.md"]))
        XCTAssertEqual(after, "[Read](./Guide.md)")
        let wiki = "[[Old#Part|Read]]"
        let draft = try XCTUnwrap(MarkdownLinkDraft(wiki, selection: (wiki as NSString).range(of: "Old")))
        let web = MarkdownLinkDraft.LinkFields(label: draft.label, destination: "example.com", mode: .web)
        let change = try XCTUnwrap(draft.edit(in: wiki, fields: web))
        XCTAssertEqual(change.applying(to: wiki), "[Read](https://example.com)")
    }

    private func retarget(
        _ before: String, selecting term: String, to path: String, in links: NeighborhoodLinks
    ) throws -> String {
        let draft = try XCTUnwrap(MarkdownLinkDraft(before, selection: (before as NSString).range(of: term)))
        let suffix = draft.noteSuffix(in: links.library)
        let source = "Folder/Index.md"
        let target = try XCTUnwrap(MarkdownNoteTarget(path: path, source: source, wiki: draft.wiki,
                                                     suffix: suffix, in: links))
        let fields = MarkdownLinkDraft.LinkFields(label: draft.label, destination: target.destination,
                                                  mode: .note, selected: target)
        let change = try XCTUnwrap(draft.edit(in: before, fields: fields))
        let after = change.applying(to: before)
        let restored = MarkdownEdit(NSRange(location: change.range.location, length: change.replacement.utf16.count),
                                    (before as NSString).substring(with: change.range)).applying(to: after)
        XCTAssertEqual(Data(restored.utf8), Data(before.utf8))
        let opened = try XCTUnwrap(MarkdownLinkDraft(after, selection: change.selection))
        let actual = opened.destination.navigationTarget(wiki: opened.wiki)
        XCTAssertEqual(links.destinationForReading(actual, from: source)?.note.path, path)
        XCTAssertEqual(opened.noteSuffix(in: links.library), suffix)
        return after
    }

    private func context(_ paths: [String]) -> NeighborhoodLinks {
        let notes = paths.map { Note(path: $0, source: "# " + $0.stem, modified: .distantPast) }
        return NeighborhoodLinks(library: Library(notes: notes), workspaceAlias: nil)
    }
}
