import XCTest
@testable import TolariaCore

final class MarkdownLinkTests: XCTestCase {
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
