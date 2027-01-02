import XCTest
@testable import TolariaCore

final class MarkdownSlashCommandTests: XCTestCase {
    func testCommandMenuDoesNotLoseHighlightedActionOnRefresh() throws {
        let match = try completion("/")
        let commands = MarkdownSlashCommand.choices(for: match, label: { $0.rawValue })
        var picker = try XCTUnwrap(MarkdownPicker(match: match, options: commands))
        let previous = try XCTUnwrap(commands.firstIndex { $0.command == .previousBlock })
        picker.move(by: previous)
        let refreshed = MarkdownPicker(match: match, options: commands.reversed(), restoring: picker.highlight)
        XCTAssertEqual(refreshed?.current.command, .previousBlock)
    }

    func testNavigationAndExamplesConsumeJustTheQueryAndRejectStaleInput() throws {
        let prefix = "# 🌲\r\n\r\n  ## "
        for alias in ["prev", "next", "guide"] {
            let input = prefix + "/" + alias
            let match = try completion(input)
            let options = MarkdownSlashCommand.choices(for: match, label: { $0.rawValue })
            let picker = try XCTUnwrap(MarkdownPicker(match: match, options: options))
            let caret = NSRange(location: input.utf16.count, length: 0)
            let edit = try XCTUnwrap(picker.accept(picker.current, in: input, selection: caret))
            XCTAssertEqual(edit.applying(to: input), prefix)
            XCTAssertNil(picker.accept(picker.current, in: input + "!", selection: caret))
            XCTAssertNil(picker.accept(picker.current, in: input, selection: caret, composing: true))
        }
    }

    func testCalloutUsesDesktopTipSyntaxAndReplacesTheHeadingMarker() throws {
        let text = "  ## /tip"
        let match = try completion(text)
        let options = MarkdownSlashCommand.choices(for: match, label: { $0.rawValue })
        let edit = try XCTUnwrap(match.edit(for: XCTUnwrap(options.first)))
        XCTAssertEqual(edit.applying(to: text), "  > [!TIP] ")
    }

    func testAdjacentBlocksSkipBlankLinesAndStayOutsideFences() throws {
        let text = "# 🌲\r\n\r\n```swift\nlet a = 1\n```\n\n## \n\n| A | B |\n| --- | --- |\n| 1 | 2 |"
        let outline = NoteOutline(text)
        let cursor = NSRange(location: NSMaxRange((text as NSString).range(of: "## ")), length: 0)
        let previous = try XCTUnwrap(outline.adjacent(to: cursor, forward: false))
        let next = try XCTUnwrap(outline.adjacent(to: cursor, forward: true))
        XCTAssertEqual(previous.kind, .source(.code))
        XCTAssertEqual(next.kind, .table)
        XCTAssertNil(outline.adjacent(to: NSRange(location: 0, length: 0), forward: false))
        XCTAssertNil(outline.adjacent(to: NSRange(location: next.id, length: 0), forward: true))
    }

    func testNewWikilinkUsesTheSelectedLabelAndChecksTheOriginalSnapshot() throws {
        let text = "Visit this spot"
        let draft = try XCTUnwrap(MarkdownLinkDraft(text, selection: (text as NSString).range(of: "this spot"),
                                                    newWikilink: true))
        let edit = try XCTUnwrap(draft.edit(in: text, label: draft.label, destination: "Trips/Beach"))
        XCTAssertEqual(edit.applying(to: text), "Visit [[Trips/Beach|this spot]]")
        XCTAssertNil(draft.edit(in: text + "!", label: draft.label, destination: "Trips/Beach"))
    }

    func testSlashLinkWaitsForSaveAndReplacesOnlyTheCommandBesideFormatting() throws {
        for neighbor in ["`keep`", "[[Old|Keep]]", "[Keep](https://example.org)", "**Keep**", "![Keep](cover.jpg)"] {
            let source = "/link" + neighbor
            let caret = NSRange(location: 5, length: 0)
            let command = try linkCommand(in: source, at: caret)
            let draft = try XCTUnwrap(MarkdownLinkDraft(source, replacingSlash: command, at: caret))
            XCTAssertTrue(draft.matches(source))
            XCTAssertFalse(draft.existing, neighbor)
            XCTAssertTrue(draft.label.isEmpty)
            XCTAssertEqual(draft.range, command.range)
            XCTAssertNil(draft.unlink(in: source))
            let edit = try XCTUnwrap(draft.edit(in: source, label: "New", destination: "Target"))
            XCTAssertEqual(edit.applying(to: source), "[[Target|New]]" + neighbor)
        }
    }

    func testSlashLinkPreservesHeadingAndCanBeReversedInOneEdit() throws {
        let prefix = "# 🌲\r\n\r\n  ## "
        for query in ["/", "/link", "/wiki", "/link to note"] {
            let source = prefix + query + "`keep`"
            let caret = NSRange(location: (prefix + query).utf16.count, length: 0)
            let command = try linkCommand(in: source, at: caret)
            let draft = try XCTUnwrap(MarkdownLinkDraft(source, replacingSlash: command, at: caret))
            let edit = try XCTUnwrap(draft.edit(in: source, label: "", destination: "🌊"))
            let result = edit.applying(to: source)
            XCTAssertEqual(result, prefix + "[[🌊]]`keep`")
            XCTAssertEqual((result as NSString).substring(with: edit.selection), "🌊")
            let replaced = (source as NSString).substring(with: edit.range)
            XCTAssertEqual(replaced, query)
            let inserted = NSRange(location: edit.range.location, length: edit.replacement.utf16.count)
            XCTAssertTrue(MarkdownEdit(inserted, replaced).applying(to: result).utf8.elementsEqual(source.utf8))
        }
    }

    func testSlashLinkRejectsMovedCaretDifferentCommandRangeAndChangedSource() throws {
        let source = "/link`keep`"
        let caret = NSRange(location: 5, length: 0)
        let command = try linkCommand(in: source, at: caret)
        let moved = NSRange(location: 4, length: 0)
        XCTAssertNil(MarkdownLinkDraft(source, replacingSlash: command, at: moved))
        XCTAssertNil(MarkdownLinkDraft("plain`keep`", replacingSlash: command, at: caret))
        let wide = MarkdownEdit(NSRange(location: 0, length: source.utf16.count), "")
        XCTAssertNil(MarkdownLinkDraft(source, replacingSlash: wide, at: caret))
        let draft = try XCTUnwrap(MarkdownLinkDraft(source, replacingSlash: command, at: caret))
        XCTAssertNil(draft.edit(in: "/link`lost`", label: "", destination: "Target"))
        XCTAssertNil(draft.edit(in: source, label: "", destination: ""))
        XCTAssertTrue(draft.matches(source))
    }

    private func linkCommand(in source: String, at caret: NSRange) throws -> MarkdownEdit {
        let match = try XCTUnwrap(MarkdownCompletion(in: source, selection: caret))
        let choices = MarkdownCatalog().choices(for: match)
        let picker = try XCTUnwrap(MarkdownPicker(match: match, options: choices))
        let link = try XCTUnwrap(choices.first { $0.command == .linkToNote })
        return try XCTUnwrap(picker.accept(link, in: source, selection: caret))
    }

    func testOrdinaryLinkEditingStillOpensTheLinkAtItsFirstCharacter() throws {
        let body = "🌊 [[Old|Keep]] **after**"
        let start = (body as NSString).range(of: "[[").location
        let caret = NSRange(location: start, length: 0)
        let draft = try XCTUnwrap(MarkdownLinkDraft(body, selection: caret))
        XCTAssertTrue(draft.existing)
        XCTAssertEqual(draft.label, "Keep")
        let edit = try XCTUnwrap(draft.edit(in: body, label: draft.label, destination: "Changed"))
        XCTAssertEqual(edit.applying(to: body), "🌊 [[Changed|Keep]] **after**")
    }

    private func completion(_ text: String) throws -> MarkdownCompletion {
        let caret = NSRange(location: text.utf16.count, length: 0)
        return try XCTUnwrap(MarkdownCompletion(in: text, selection: caret))
    }
}
