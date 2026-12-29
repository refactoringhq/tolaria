import XCTest
@testable import TolariaCore

final class MarkdownLinkTests: XCTestCase {
    func testTableLabelEditAndUnlinkPreserveColumnsAndLineEndings() throws {
        let link = "[Guide](https://example.org)"
        let source = "🍇\r\n\r\n| A | B |\r\n| :--- | ---: |\r\n| \(link) | ok |\r\n\r\nTail"
        let draft = try XCTUnwrap(MarkdownLinkDraft(source, selection: (source as NSString).range(of: "Guide")))
        let edit = try XCTUnwrap(draft.edit(in: source, label: "A|B", destination: draft.destination))
        let saved = edit.applying(to: source)
        XCTAssertEqual(saved, source.replacingOccurrences(of: "Guide", with: #"A\|B"#))
        XCTAssertEqual((saved as NSString).substring(with: edit.selection), #"A\|B"#)
        let table = try XCTUnwrap(MarkdownBlocks(saved).tables.first)
        XCTAssertEqual(table.alignments, [.left, .right])
        XCTAssertEqual(table[1, 0], "[A|B](https://example.org)")
        XCTAssertEqual(table[1, 1], "ok")

        let reopened = try XCTUnwrap(MarkdownLinkDraft(saved, selection: edit.selection))
        XCTAssertEqual(reopened.label, "A|B")
        XCTAssertNil(reopened.edit(in: saved, label: reopened.label, destination: reopened.destination))
        let plain = try XCTUnwrap(reopened.unlink(in: saved))
        XCTAssertEqual(plain.applying(to: saved), source.replacingOccurrences(of: link, with: #"A\|B"#))
    }

    func testWikiAliasInTableKeepsItsDestinationWhenReopened() throws {
        let source = "Name|Count\n---|---\n[[Guide]]|2"
        let draft = try XCTUnwrap(MarkdownLinkDraft(source, selection: (source as NSString).range(of: "Guide")))
        let edit = try XCTUnwrap(draft.edit(in: source, label: "Overview", destination: "Docs/Guide"))
        let saved = edit.applying(to: source)
        XCTAssertEqual(saved, "Name|Count\n---|---\n[[Docs/Guide\\|Overview]]|2")
        let table = try XCTUnwrap(MarkdownBlocks(saved).tables.first)
        XCTAssertEqual(table[1, 0], "[[Docs/Guide|Overview]]")
        XCTAssertEqual(NotePreview(saved).links, ["Docs/Guide"])
        let reopened = try XCTUnwrap(MarkdownLinkDraft(saved, selection: edit.selection))
        XCTAssertEqual(reopened.actionTarget, "Docs/Guide")
        XCTAssertEqual(reopened.label, "Overview")
        XCTAssertEqual(reopened.unlink(in: saved)?.applying(to: saved), "Name|Count\n---|---\nOverview|2")
    }

    func testLinkSheetRejectsCrossingATableBorderButLeavesProsePipesLiteral() throws {
        let source = "A|B\n---|---\nLeft|Right\n\nOutside"
        let span = (source as NSString).range(of: "Left|Right")
        let draft = MarkdownLinkDraft(source, selection: span)
        XCTAssertNil(draft?.edit(in: source, label: "Combined", destination: "example.com"))
        let prose = try XCTUnwrap(MarkdownLinkDraft(source, selection: (source as NSString).range(of: "Outside")))
        let edit = try XCTUnwrap(prose.edit(in: source, label: "A|B", destination: "example.com"))
        XCTAssertEqual(edit.replacement, "[A|B](https://example.com)")
    }

    func testAddingALinkFromAnEscapedPipeIncludesItsEscape() throws {
        let source = "A|B\n---|---\nX|A\\|B"
        let selection = (source as NSString).range(of: "|B", options: .backwards)
        let draft = try XCTUnwrap(MarkdownLinkDraft(source, selection: selection))
        let edit = try XCTUnwrap(draft.edit(in: source, label: draft.label, destination: "example.org"))
        let saved = edit.applying(to: source)
        XCTAssertEqual(saved, "A|B\n---|---\nX|A[\\|B](https://example.org)")
        XCTAssertEqual(MarkdownLinkDraft(saved, selection: edit.selection)?.actionTarget, "https://example.org")
    }

    func testUnlinkWikiAliasContainingALiteralPipe() throws {
        let source = "A|B\n---|---\nX|[[Docs\\|A\\|B]]"
        let draft = try XCTUnwrap(MarkdownLinkDraft(source, selection: (source as NSString).range(of: "Docs")))
        XCTAssertEqual(draft.label, "A|B")
        XCTAssertEqual(draft.unlink(in: source)?.applying(to: source), "A|B\n---|---\nX|A\\|B")
    }

    func testNewLinkAtEndOfLastTableCellEscapesLiteralPipe() throws {
        let source = "A|B\n---|---\nX|Y"
        let caret = NSRange(location: source.utf16.count, length: 0)
        let draft = try XCTUnwrap(MarkdownLinkDraft(source, selection: caret))
        let edit = try XCTUnwrap(draft.edit(in: source, label: "A|B", destination: "example.org"))
        XCTAssertEqual(edit.applying(to: source), source + "[A\\|B](https://example.org)")
    }

    func testAddingALinkAfterATableCannotTurnProseIntoARaggedRow() throws {
        let source = "A|B\n---|---\nX|Y\nOutside"
        let draft = try XCTUnwrap(MarkdownLinkDraft(source, selection: (source as NSString).range(of: "Outside")))
        XCTAssertTrue(draft.canEdit(.init(label: "Overview", destination: "example.org")))
        XCTAssertFalse(draft.canEdit(.init(label: "Overview", destination: "bad url")))
        XCTAssertNil(draft.edit(in: source, label: "A|B|C", destination: "example.org"))
    }

    func testEscapedSelectionRoundTripsThroughExistingTokenizer() throws {
        let label = "A [title] and C:\\One"
        let selection = NSRange(location: 0, length: label.utf16.count)
        let command = MarkdownAction.link.edit(in: label, selection: selection)
        XCTAssertEqual(command.replacement, "[A \\[title\\] and C:\\\\One](https://)")
        let document = command.applying(to: label)
        let link = try XCTUnwrap(MarkdownSyntax.tokens(in: document).first { $0.kind == .link })
        XCTAssertEqual(link.target, "https://")
    }

    func testAddingLinkNormalizesDomainAndSelectsEscapedLabelWithoutTouchingNeighbors() throws {
        let source = "🧑🏽‍💻\r\nReview [A] and B.\r\n"
        let selection = (source as NSString).range(of: "[A]")
        let draft = try XCTUnwrap(MarkdownLinkDraft(source, selection: selection))
        XCTAssertFalse(draft.existing)
        XCTAssertEqual(draft.label, "[A]")
        let edit = try XCTUnwrap(draft.edit(in: source, label: draft.label, destination: " docs.example.org/a_(b) "))
        let after = edit.applying(to: source)
        XCTAssertEqual(after, "🧑🏽‍💻\r\nReview [\\[A\\]](https://docs.example.org/a_(b)) and B.\r\n")
        XCTAssertEqual((after as NSString).substring(with: edit.selection), "\\[A\\]")
        let reopened = try XCTUnwrap(MarkdownLinkDraft(after, selection: edit.selection))
        XCTAssertEqual(reopened.label, "[A]")
        XCTAssertEqual(reopened.destination, "https://docs.example.org/a_(b)")
    }

    func testChangingSecondLinkPreservesTitleAngleBracketsAndOtherOccurrences() throws {
        let source = "[old](https://site.test)\r\n🔗 [old](<https://site.test> \"Keep me\") tail"
        let selected = (source as NSString).range(of: "old", options: .backwards)
        let draft = try XCTUnwrap(MarkdownLinkDraft(source, selection: selected))
        XCTAssertTrue(draft.existing)
        XCTAssertEqual(draft.destination, "https://site.test")
        XCTAssertNil(draft.edit(in: source, label: "old", destination: draft.destination))
        let edit = try XCTUnwrap(draft.edit(in: source, label: "New", destination: "example.org/help"))
        XCTAssertEqual(edit.applying(to: source),
                       "[old](https://site.test)\r\n🔗 [New](<https://example.org/help> \"Keep me\") tail")
        let unlinked = try XCTUnwrap(draft.unlink(in: source))
        XCTAssertEqual(unlinked.applying(to: source), "[old](https://site.test)\r\n🔗 old tail")
    }

    func testAliasedAndUnaliasedWikiRetargetsUseCanonicalPaths() throws {
        let source = "Before [[Team/Jo#Bio|Joe]] / [[Team/Jo]] after"
        let first = try XCTUnwrap(MarkdownLinkDraft(source, selection: (source as NSString).range(of: "Joe")))
        XCTAssertTrue(first.wiki)
        XCTAssertEqual(first.label, "Joe")
        let edit = try XCTUnwrap(first.edit(in: source, label: first.label, destination: "Team/Rae#Info"))
        XCTAssertEqual(edit.applying(to: source), "Before [[Team/Rae#Info|Joe]] / [[Team/Jo]] after")
        let second = try XCTUnwrap(MarkdownLinkDraft(source, selection: NSRange(location: 35, length: 0)))
        XCTAssertEqual(second.label, "")
        let revised = try XCTUnwrap(second.edit(in: source, label: "", destination: "Team/Rae"))
        XCTAssertEqual(revised.applying(to: source), "Before [[Team/Jo#Bio|Joe]] / [[Team/Rae]] after")
        XCTAssertEqual(second.unlink(in: source)?.applying(to: source), "Before [[Team/Jo#Bio|Joe]] / Team/Jo after")
        XCTAssertNil(first.edit(in: source, label: "Joe", destination: "bad|alias"))
        XCTAssertNil(first.edit(in: source, label: "Joe", destination: "../outside"))
    }

    func testMalformedURLsAndUnsafeOrStaleReplacementsAreInert() throws {
        let source = "Before [A](https://example.org) after"
        let draft = try XCTUnwrap(MarkdownLinkDraft(source, selection: NSRange(location: 9, length: 0)))
        for candidate in ["", "http://", "not a domain", "javascript:alert(1)", "file:///private", "data:text/html,x",
                          "https://user:pass@host.test", "https://site.invalid/a\n[b](x)", "https://a.test/%0a"] {
            XCTAssertNil(draft.edit(in: source, label: "A", destination: candidate), candidate)
        }
        let stale = source.replacingOccurrences(of: "Before", with: "Before!")
        XCTAssertNil(draft.edit(in: stale, label: "Updated", destination: "example.com"))
        XCTAssertNil(draft.unlink(in: stale))
        XCTAssertNil(draft.edit(in: source, label: "unsafe\nlabel", destination: "example.com"))
        XCTAssertNotNil(draft.edit(in: source, label: "mail", destination: "mailto:a@example.com"))
    }

    func testTelephoneLinksCanBeCreatedReopenedAndRetargeted() throws {
        let text = "Call desk"
        let selection = (text as NSString).range(of: "desk")
        let draft = try XCTUnwrap(MarkdownLinkDraft(text, selection: selection))
        let edit = try XCTUnwrap(draft.edit(in: text, label: "desk", destination: "tel:+1234"))
        let saved = edit.applying(to: text)
        XCTAssertEqual(saved, "Call [desk](tel:+1234)")
        let link = try XCTUnwrap(MarkdownLinkDraft(saved, selection: (saved as NSString).range(of: "desk")))
        XCTAssertEqual(link.actionTarget, "tel:+1234")
        let change = try XCTUnwrap(link.edit(in: saved, label: "desk", destination: "TEL:555-0100"))
        let reopened = ReadingInline.parse(change.applying(to: saved))
        XCTAssertEqual(reopened.last?.navigationTarget, "TEL:555-0100")
    }

    func testTelephoneLinksRejectNonNumbersAndDialCommands() throws {
        for target in ["tel:", "tel:+", "tel:---", "tel://123", "tel:1+23", "tel:123#4", "tel:123?x=5",
                       "tel:%2A123%23", "tel:123,4", "tel:123%3B4", "tel:123%0A", "telprompt:123"] {
            let source = "[desk](\(target))"
            let link = try XCTUnwrap(MarkdownLinkDraft(source, selection: NSRange(location: 2, length: 0)))
            XCTAssertNil(link.actionTarget, target)
            XCTAssertNil(link.edit(in: source, label: "Contact", destination: target), target)
        }
    }

    func testNoNestedLinksInCodeImagesOrCrossingSelections() {
        let source = "`[one](https://example.org)`\n![image](cover.png)\n[A](a) [B](b)\n~~~\n[[Code]]\n~~~"
        for label in ["one", "image", "A](a) [B", "Code"] {
            let selected = (source as NSString).range(of: label)
            XCTAssertNil(MarkdownLinkDraft(source, selection: selected), label)
        }
    }

    func testOpeningAnEditorLinkRequiresCommandOrControl() {
        XCTAssertFalse(MarkdownLinkDraft.opens(command: false, control: false))
        XCTAssertTrue(MarkdownLinkDraft.opens(command: true, control: false))
        XCTAssertTrue(MarkdownLinkDraft.opens(command: false, control: true))
        XCTAssertTrue(MarkdownLinkDraft.opens(command: true, control: true))
    }

    func testEmbeddedImageCannotBeUnlinkedAsAnIncompleteOuterTextLink() {
        let markdown = "Before [![Chart](images/chart.png)](https://docs.example.org) after"
        let selection = (markdown as NSString).range(of: "Chart")
        XCTAssertNil(MarkdownLinkDraft(markdown, selection: selection))
        let exclamation = "Before !"
        let position = NSRange(location: exclamation.utf16.count, length: 0)
        XCTAssertNil(MarkdownLinkDraft(exclamation, selection: position))
    }

    func testOpeningAndRetargetingLocalLinksKeepsTitleAndSpacesSeparate() throws {
        let source = "[Guide](<Notes/Old guide.md#Intro> \"Quick start\")"
        let capture = try XCTUnwrap(MarkdownLinkDraft(source, selection: NSRange(location: 2, length: 0)))
        XCTAssertEqual(capture.actionTarget, "Notes/Old guide.md#Intro")
        let edit = try XCTUnwrap(capture.edit(in: source, label: "Guide", destination: "Docs/Next guide.md#Start"))
        XCTAssertEqual(edit.applying(to: source), "[Guide](<Docs/Next guide.md#Start> \"Quick start\")")
    }
}
