import XCTest
@testable import TolariaCore

final class HeadingLinkTests: XCTestCase {
    func testAppLinkSeparatesTheFragmentAndDecodesEachComponentOnce() throws {
        let path = "Work/Plan #2%23.md"
        let target = try XCTUnwrap(NoteLink(vault: "desk", path: path, fragment: "Beta #2%20"))
        let url = try XCTUnwrap(target.url)
        XCTAssertEqual(url.absoluteString, "tolaria://desk/Work/Plan%20%232%2523.md#Beta%20%232%2520")
        XCTAssertEqual(NoteLink(url: url), target)
        let plain = try XCTUnwrap(NoteLink(vault: "desk", path: path)?.url)
        XCTAssertEqual(NoteLink(url: plain)?.path, path)
        XCTAssertNil(NoteLink(url: plain)?.fragment)
        XCTAssertNil(NoteLink(url: try XCTUnwrap(URL(string: "tolaria://desk/..%2FA.md#Part"))))
    }

    func testWikiAndMarkdownRespectTheirOwnResolutionRules() {
        let links = context(["Folder/Start.md", "Plan.md", "Folder/Plan.md"])
        let source = "Folder/Start.md"
        let wiki = links.destinationForReading("[[Plan.md#Private beta|Alias]]", from: source)
        XCTAssertEqual(wiki?.note.path, "Plan.md")
        XCTAssertEqual(wiki?.fragment, "Private beta")
        let relative = links.destinationForReading("Plan.md#Private%20beta", from: source)
        XCTAssertEqual(relative?.note.path, "Folder/Plan.md")
        XCTAssertEqual(relative?.fragment, "Private beta")
        XCTAssertEqual(links.destinationForReading("[[#Private beta]]", from: source)?.note.path, source)
        XCTAssertEqual(links.destinationForReading("#Private%20beta", from: source)?.fragment, "Private beta")
        XCTAssertNil(links.destinationForReading("../../Plan.md#Private%20beta", from: source))
        XCTAssertNil(links.destinationForReading("plot.png#page=2", from: source))
    }

    func testHashFilenamesTakePrecedenceOverShorterWikiNames() {
        let links = context(["Guide.md", "Guide#Part.md", "C# Primer.md"])
        let literal = links.destinationForReading("[[Guide#Part]]", from: "Guide.md")
        XCTAssertEqual(literal?.note.path, "Guide#Part.md")
        XCTAssertNil(literal?.fragment)
        for link in ["[[C# Primer.md#Overview]]", "[[C%23%20Primer.md#Overview]]", "C%23%20Primer.md#Overview"] {
            let target = links.destinationForReading(link, from: "Guide.md")
            XCTAssertEqual(target?.note.path, "C# Primer.md", link)
            XCTAssertEqual(target?.fragment, "Overview", link)
        }
        XCTAssertNil(links.destinationForReading("[[Guide%23Missing.md]]", from: "Guide.md"))
        XCTAssertNil(links.destinationForReading("[[Missing.md#Overview]]", from: "Guide.md"))
    }

    func testHeadingLookupUsesTheOutlineAndCountsUTF16InRawSource() throws {
        let prefix = "---\r\ntype: Note\r\n---\r\n"
        let body = "# Plan\r\n🌱\r\n~~~\r\n## Hidden\r\n~~~\r\n## Private beta\r\n## Private beta"
        let source = prefix + body
        let outline = NoteOutline(source, title: "Plan", raw: true)
        let first = try XCTUnwrap(outline.heading(for: "plan"))
        XCTAssertEqual(outline.location(of: first, in: source), prefix.utf16.count)
        let heading = try XCTUnwrap(outline.heading(for: "PRIVATE-beta"))
        XCTAssertEqual(outline.location(of: heading, in: source), (source as NSString).range(of: "## Private").location)
        XCTAssertNil(outline.location(of: heading, in: source + "!"))
        XCTAssertNil(outline.heading(for: "Hidden"))
        XCTAssertNil(outline.heading(for: "🌱"))
        XCTAssertEqual(NoteOutline("## A B\n## A-B").heading(for: "A-B")?.title, "A-B")
    }

    func testRealSectionWinsOverSyntheticFilenameButOpeningHeadingStillWins() throws {
        let link = try XCTUnwrap(NoteLink(url: XCTUnwrap(URL(string: "tolaria://desk/Plan.md#Plan"))))
        let fragment = try XCTUnwrap(link.fragment)
        let prefix = "A 🌊 title\r\n\r\nIntroduction\n\n"
        let body = prefix + "## Plan\n\n## Plan"
        let outline = NoteOutline(body, title: link.path.stem)
        let section = try XCTUnwrap(outline.heading(for: fragment))
        XCTAssertEqual(outline.location(of: section, in: body), prefix.utf16.count)
        XCTAssertEqual(NoteOutline("# Plan\n## Plan", title: "Plan").heading(for: fragment)?.level, 1)
        XCTAssertEqual(NoteOutline("Intro", title: "Plan").heading(for: fragment)?.id, -1)
        let slug = NoteOutline("Intro\n## Project plan", title: "Project-plan")
        XCTAssertEqual(slug.heading(for: "project-plan")?.level, 2)
    }

    func testInMemoryRewriteIncludesAssetsAndPreservesTheOriginalLibrary() throws {
        let text = "[[desk/Work/plot.png|Chart]] ![Photo](Work/photo.png) [[Work/Guide#Part|Read]]"
        let index = Note(path: "Index.md", source: text, modified: .distantPast)
        let guide = Note(path: "Work/Guide.md", source: "# Guide", modified: .distantPast)
        let library = Library(notes: [index, guide])
        let moved = ["Work/plot.png": "Lab/plot.png", "Work/photo.png": "Lab/photo.png", guide.path: "Lab/Guide.md"]
        let rewrite = VaultLinkRewrite(library: library, filePaths: Set(moved.keys).union([index.path]),
                                       alias: "desk", moved: moved)
        let revisions = try rewrite.edits()
        XCTAssertEqual(revisions.map(\.oldPath), [index.path])
        let expected = "[[desk/Lab/plot.png|Chart]] ![Photo](Lab/photo.png) [[Lab/Guide#Part|Read]]"
        XCTAssertEqual(revisions.first?.after, Data(expected.utf8))
        XCTAssertEqual(library[index.path]?.source, text)
    }

    func testMovingShorterNameDoesNotStealLiteralHashLinks() throws {
        let paths = ["Guide#Part.md", "Work/Guide.md"]
        let text = "[[Guide#Part]] [[Guide#Part#Topic|Alias]] [[Guide#Part.md]]\r\n[[Work/Guide#Part]]"
        let changed = try rewritten(text, paths: paths, moved: ["Work/Guide.md": "Plans/Work/Guide.md"])
        let expected = text.replacingOccurrences(of: "Work/Guide", with: "Plans/Work/Guide")
        XCTAssertEqual(Data(changed.utf8), Data(expected.utf8))
    }

    func testMovingLiteralHashFileKeepsItsOwnEncodedHeadingAndAlias() throws {
        let paths = ["Guide#Part.md", "Work/Guide.md"]
        let text = "[[Guide#Part]] [[Guide#Part#Two%20words|See]] [[Guide%23Part#Bio]]\r\n[[Work/Guide#Bio]]"
        let path = "Plans/Guide#Part.md"
        let changed = try rewritten(text, paths: paths, moved: ["Guide#Part.md": path])
        let expected = "[[Plans/Guide#Part]] [[Plans/Guide#Part#Two%20words|See]] [[Plans/Guide%23Part#Bio]]"
        XCTAssertEqual(Data(changed.utf8), Data((expected + "\r\n[[Work/Guide#Bio]]").utf8))
        let links = context([path, "Work/Guide.md"])
        let target = links.destinationForReading("[[Plans/Guide#Part#Two%20words|See]]", from: "Index.md")
        XCTAssertEqual(target?.note.path, path)
        XCTAssertEqual(target?.fragment, "Two words")
        let restored = try rewritten(changed, paths: [path, "Work/Guide.md"], moved: [path: paths[0]])
        XCTAssertEqual(Data(restored.utf8), Data(text.utf8))
    }

    func testMovingHeadingTargetAvoidsShadowingByLiteralFileAtItsNewPath() throws {
        let paths = ["Guide.md", "Plans/Guide#Part.md"]
        let changed = try rewritten("[[Guide#Part|Read]]", paths: paths, moved: ["Guide.md": "Plans/Guide.md"])
        XCTAssertEqual(changed, "[[Plans/Guide.md#Part|Read]]")
        let links = context(["Plans/Guide.md", "Plans/Guide#Part.md"])
        let target = links.destinationForReading(changed, from: "Index.md")
        XCTAssertEqual(target?.note.path, "Plans/Guide.md")
        XCTAssertEqual(target?.fragment, "Part")
    }

    private func rewritten(_ text: String, paths: [String], moved: [String: String]) throws -> String {
        let index = Note(path: "Index.md", source: text, modified: .distantPast)
        let library = context(paths).library.replacing(index)
        let rewrite = VaultLinkRewrite(library: library, filePaths: Set(paths + [index.path]), alias: nil, moved: moved)
        let change = try rewrite.edits().first { $0.oldPath == index.path }
        guard let change else { return text }
        return try XCTUnwrap(String(data: change.after, encoding: .utf8))
    }

    private func context(_ paths: [String]) -> NeighborhoodLinks {
        let notes = paths.map { Note(path: $0, source: "# " + $0.stem, modified: .distantPast) }
        return NeighborhoodLinks(library: Library(notes: notes), workspaceAlias: nil)
    }
}
