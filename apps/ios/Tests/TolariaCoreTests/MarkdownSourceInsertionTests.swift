import XCTest
@testable import TolariaCore

final class MarkdownSourceInsertionTests: XCTestCase {
    func testInsertMenuPreservesSelectedTextForEveryBlockInBothModes() throws {
        let text = "Before 🌊 Keep [[Trip|map]] after"
        let selection = (text as NSString).range(of: "🌊 Keep [[Trip|map]]")
        for action in MarkdownAction.blocks {
            for raw in [false, true] {
                let edit = try XCTUnwrap(action.toolbarEdit(in: text, selection: selection, sourceMode: raw,
                                                           placeholder: "sample"))
                XCTAssertEqual(edit.range, NSRange(location: NSMaxRange(selection), length: 0), action.rawValue)
                let result = edit.applying(to: text)
                XCTAssertTrue(result.hasPrefix("Before 🌊 Keep [[Trip|map]]"), action.rawValue)
                XCTAssertTrue(result.hasSuffix(" after"), action.rawValue)
                if raw, action == .codeBlock { XCTAssertTrue(result.contains("sample")) }
            }
        }
    }

    func testOrdinaryInlineFormattingStillWrapsSelection() throws {
        let text = "A book"
        let range = (text as NSString).range(of: "book")
        let edit = try XCTUnwrap(MarkdownAction.bold.toolbarEdit(in: text, selection: range))
        XCTAssertEqual(edit.applying(to: text), "A **book**")
    }

    func testBlockCommandsAtCaretAndSelectionKeepNestedLinksWhole() throws {
        for token in ["**[[Trip|map]]**", "[![map](beach.png)](https://example.org)",
                      "[See ![map](file.png) now](https://example.org)", "[map](https://example.org)"] {
            let text = token + " after"
            let visible = (text as NSString).range(of: "map")
            for selection in [visible, NSRange(location: NSMaxRange(visible), length: 0)] {
                let menu = try XCTUnwrap(BlockMenu(text, selection))
                let expected = token + "\n\n***\n\n after"
                XCTAssertEqual(menu.insertion(.divider).applying(to: text), expected)
                let stage = try XCTUnwrap(MarkdownSourceInsertion(text, selection: selection, action: .codeBlock))
                let edit = try XCTUnwrap(stage.edit(stage.blocks.sources[0], in: text, selection: selection))
                XCTAssertTrue(edit.applying(to: text).hasPrefix(token + "\n\n"), token)
            }
        }
        let plain = try XCTUnwrap(BlockMenu("📍 Trip", NSRange(location: 0, length: 0)))
        XCTAssertEqual(plain.insertionPoint.location, 0)
    }

    func testCaretWithinCodeInALinkOrItsDestinationKeepsTheWholeLink() throws {
        for label in ["See `map` now", "See ![map](file.png) now"] {
            let link = "[\(label)](https://example.org/a_(b))"
            let text = "Before " + link + " after"
            for needle in ["map", "example", "a_("] {
                let position = NSMaxRange((text as NSString).range(of: needle))
                let menu = try XCTUnwrap(BlockMenu(text, NSRange(location: position, length: 0)))
                XCTAssertEqual(menu.insertion(.divider).applying(to: text), "Before " + link + "\n\n***\n\n after")
            }
        }
        let literal = #"Before \[See `code` map](file)"#
        let location = NSMaxRange((literal as NSString).range(of: "map"))
        let menu = try XCTUnwrap(BlockMenu(literal, NSRange(location: location, length: 0)))
        XCTAssertEqual(menu.insertionPoint.location, location)
    }

    func testVisibleSelectionKeepsHiddenLinkDestinationsAndClosingDelimitersIntact() throws {
        let marks = ["[[Trip|map]]", "[map](https://example.org/a_(b))", "![map](beach.png)",
                     "**map**", "**[[Trip|map]]**", "==map==", "`map`"]
        for mark in marks {
            let prefix = "🌊 Cafe\u{301} " + mark
            let suffix = " after\n"
            let text = prefix + suffix
            let selection = (text as NSString).range(of: "map")
            let menu = try XCTUnwrap(BlockMenu(text, selection))
            let toolbar = try XCTUnwrap(MarkdownAction.divider.toolbarEdit(in: text, selection: selection))
            for edit in [menu.insertion(.divider), toolbar] {
                let expected = prefix + "\n\n***\n\n" + suffix
                XCTAssertTrue(edit.applying(to: text).utf8.elementsEqual(expected.utf8), mark)
            }
            let stage = try XCTUnwrap(MarkdownSourceInsertion(text, selection: selection, action: .codeBlock))
            let draft = try XCTUnwrap(stage.blocks.sources.first)
            let edit = try XCTUnwrap(stage.edit(draft, in: text, selection: selection))
            let expected = prefix + "\n\n" + (try XCTUnwrap(draft.rendered)) + "\n\n" + suffix
            XCTAssertTrue(edit.applying(to: text).utf8.elementsEqual(expected.utf8), mark)
        }
    }

    func testTypingAfterSavingSourceNeverExtendsAClosingFence() throws {
        for action in [MarkdownAction.codeBlock, .mathBlock, .mermaid, .whiteboard] {
            for newline in ["\n", "\r\n"] {
                for tail in ["", newline, newline + newline, newline + newline + "Keep 🌲"] {
                    try checkTyping(after: action, newline: newline, tail: tail)
                }
            }
        }
    }

    private func checkTyping(after action: MarkdownAction, newline: String, tail: String) throws {
        let prefix = "# 🌊" + newline + newline
        let query = "/" + action.rawValue
        let text = prefix + query + tail
        let caret = NSRange(location: (prefix + query).utf16.count, length: 0)
        let match = try XCTUnwrap(MarkdownCompletion(in: text, selection: caret))
        let stage = try XCTUnwrap(MarkdownSourceInsertion(text, selection: caret, action: action, replacing: match))
        let draft = try XCTUnwrap(stage.blocks.sources.first)
        let edit = try XCTUnwrap(stage.edit(draft, in: text, selection: caret))
        let inserted = edit.applying(to: text)
        let rendered = try XCTUnwrap(draft.rendered)
        let after = MarkdownEdit(edit.selection, "Next").applying(to: inserted)
        let atEnd = tail.allSatisfy(\.isNewline)
        let following = atEnd ? newline + newline + "Next" : newline + "Next" + String(tail.dropFirst())
        let expected = prefix + rendered + following
        XCTAssertTrue(after.utf8.elementsEqual(expected.utf8), after.debugDescription)
        XCTAssertEqual(MarkdownBlocks(after).sources.first?.kind, draft.kind)
    }

    func testTypedCreationCommitsOnlyTheConfirmedSourceAndUndoRestoresQuery() throws {
        let prefix = "# 🌲\r\n\r\n"
        let suffix = "[[Trail|Keep]]\r\n"
        for action in [MarkdownAction.codeBlock, .mathBlock, .mermaid, .whiteboard] {
            let query = "/" + action.rawValue
            let text = prefix + query + suffix
            let caret = NSRange(location: (prefix + query).utf16.count, length: 0)
            let match = try XCTUnwrap(MarkdownCompletion(in: text, selection: caret))
            let stage = try XCTUnwrap(MarkdownSourceInsertion(text, selection: caret, action: action, replacing: match))
            var draft = try XCTUnwrap(stage.blocks.sources.first)
            draft.content = action == .whiteboard ? "{\"store\":{}}" : "custom"
            XCTAssertTrue(stage.context.matches(text, caret))
            let edit = try XCTUnwrap(stage.edit(draft, in: text, selection: caret))
            XCTAssertEqual((text as NSString).substring(with: edit.range), query)
            let result = edit.applying(to: text)
            XCTAssertEqual(result, prefix + (try XCTUnwrap(draft.rendered)) + "\r\n\r\n" + suffix)
            XCTAssertEqual(MarkdownBlocks(result).sources.first?.content, draft.content)
            let range = NSRange(location: edit.range.location, length: edit.replacement.utf16.count)
            XCTAssertTrue(MarkdownEdit(range, query).applying(to: result).utf8.elementsEqual(text.utf8))
        }
    }

    func testToolbarStagingDoesNotReplaceSelectionAndRejectsChangedSourceOrCaret() throws {
        let text = "🌊 Keep [[Trip|map]]\n\nMore"
        let selection = (text as NSString).range(of: "Keep [[Trip|map]]")
        let stage = try XCTUnwrap(MarkdownSourceInsertion(text, selection: selection, action: .mermaid))
        let draft = try XCTUnwrap(stage.blocks.sources.first)
        let edit = try XCTUnwrap(stage.edit(draft, in: text, selection: selection))
        XCTAssertEqual(edit.range, NSRange(location: NSMaxRange(selection), length: 0))
        let rendered = try XCTUnwrap(draft.rendered)
        XCTAssertEqual(edit.applying(to: text), "🌊 Keep [[Trip|map]]\n\n" + rendered + "\n\nMore")
        XCTAssertNil(stage.edit(draft, in: text + "!", selection: selection))
        XCTAssertNil(stage.edit(draft, in: text, selection: NSRange(location: selection.location, length: 0)))
        XCTAssertNil(MarkdownSourceInsertion(text, selection: selection, action: .table))
    }

    func testStaleQueriesAndInvalidOrForeignDraftsCannotCommit() throws {
        let text = "/math"
        let caret = NSRange(location: 5, length: 0)
        let match = try XCTUnwrap(MarkdownCompletion(in: text, selection: caret))
        XCTAssertNil(MarkdownSourceInsertion("/code", selection: caret, action: .mathBlock, replacing: match))
        let stage = try XCTUnwrap(MarkdownSourceInsertion(text, selection: caret, action: .mathBlock, replacing: match))
        var draft = try XCTUnwrap(stage.blocks.sources.first)
        draft.content = "x\n$$\nY"
        XCTAssertNil(stage.edit(draft, in: text, selection: caret))
        let foreign = try XCTUnwrap(MarkdownBlocks("$$\n1\n$$").sources.first)
        XCTAssertNil(stage.edit(foreign, in: text, selection: caret))
    }

    func testSaveRejectsAnotherNoteRawModeAndAByteDifferentHeader() {
        let note = UUID()
        let text = "---\ntitle: Café\n---\n\nBody"
        let origin = MarkdownSourceInsertion.Origin(note: note, source: text)
        XCTAssertTrue(origin.matches(note: note, source: text, raw: false))
        XCTAssertFalse(origin.matches(note: UUID(), source: text, raw: false))
        XCTAssertFalse(origin.matches(note: note, source: text, raw: true))
        let normalized = text.decomposedStringWithCanonicalMapping
        XCTAssertEqual(normalized, text)
        XCTAssertFalse(origin.matches(note: note, source: normalized, raw: false))
    }
}
