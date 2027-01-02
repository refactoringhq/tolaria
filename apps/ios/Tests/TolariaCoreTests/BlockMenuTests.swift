import XCTest
@testable import TolariaCore

final class BlockMenuTests: XCTestCase {
    func testStudioOrderAndFilterAliases() throws {
        let expected = [
            "paragraph", "heading2", "taskList", "bulletList", "orderedList", "quote", "callout",
            "codeBlock", "table", "mathBlock", "mermaid", "divider", "linkToNote", "date", "time",
            "heading1", "datetime", "whiteboard", "heading3", "heading4", "heading5", "heading6",
            "examples", "previousBlock", "nextBlock"
        ]
        XCTAssertEqual(try names(""), expected)
        XCTAssertEqual(try names("section"), ["heading2"])
        XCTAssertEqual(try names("line"), ["divider"])
        XCTAssertEqual(try names("heading 2"), ["heading2"])
        XCTAssertEqual(try names("no matching command"), [])
    }

    func testToolbarKeepsSelectionAndRejectsChangedTextOrCaret() throws {
        let source = "# Trip\n\nPack 🌊 maps"
        let selected = (source as NSString).range(of: "🌊 maps")
        let menu = try XCTUnwrap(BlockMenu(source, selected))
        XCTAssertTrue(menu.matches(source, selected))
        XCTAssertFalse(menu.matches(source + "?", selected))
        XCTAssertFalse(menu.matches(source, NSRange(location: 0, length: 0)))
        for action in [MarkdownAction.divider, .table, .mermaid, .whiteboard] {
            let edit = menu.insertion(action)
            XCTAssertTrue(edit.applying(to: source).hasPrefix(source))
        }
        XCTAssertEqual(menu.callout.applying(to: source), "# Trip\n\n> [!TIP] Pack 🌊 maps")
    }

    func testVisibleFrenchLabelsAndOriginalActionsAreBothSearchable() {
        let names: [MarkdownAction: String] = [.heading2: "Titre 2", .mermaid: "Mermaid"]
        let visible: [MarkdownAction: String] = [.heading2: "En-tête", .mermaid: "Diagramme Mermaid"]
        func results(_ query: String) -> [MarkdownChoice] {
            BlockMenu.choices(query, label: { names[$0] ?? $0.rawValue }, commandLabel: { $0.rawValue },
                              displayTitle: { visible[$0] })
        }
        XCTAssertEqual(results("En-tête").map(\.title), ["Titre 2"])
        XCTAssertEqual(results("Diagramme Mermaid").map(\.title), ["Mermaid"])
        XCTAssertEqual(results("titre 2").compactMap(\.action), [.heading2])
        XCTAssertEqual(results("section").compactMap(\.action), [.heading2])
    }

    func testToolbarReturnsFocusToRefreshedDraftUnlessEditingEnded() throws {
        let caret = NSRange(location: 1, length: 0)
        let menu = try XCTUnwrap(BlockMenu("North", caret))
        XCTAssertEqual(menu.focus(in: "North", selection: caret, editing: true), .filter)
        XCTAssertEqual(menu.focus(in: "South", selection: caret, editing: true), .editor)
        XCTAssertEqual(menu.focus(in: "North", selection: NSRange(location: 2, length: 0), editing: true), .editor)
        XCTAssertEqual(menu.focus(in: "South", selection: caret, editing: false), .none)
    }

    func testLayoutStaysAboveKeyboardAndWithinEachColumn() {
        for width: CGFloat in [240, 375, 860] {
            let bounds = CGRect(x: 0, y: 0, width: width, height: 450)
            let caret = CGRect(x: width - 18, y: 412, width: 2, height: 23)
            let rect = BlockMenu.frame(near: caret, in: bounds, tablet: true, height: 900)
            XCTAssertTrue(bounds.contains(rect))
            XCTAssertLessThanOrEqual(rect.width, 275)
            XCTAssertLessThanOrEqual(rect.maxY, caret.minY)
            XCTAssertEqual(rect.height, 380)
        }
        let bounds = CGRect(x: 0, y: 0, width: 390, height: 520)
        let caret = CGRect(x: 22, y: 20, width: 2, height: 28)
        let rect = BlockMenu.frame(near: caret, in: bounds, tablet: false, height: 900)
        XCTAssertEqual(rect, CGRect(x: 22, y: 54, width: 275, height: 300))
    }

    private func names(_ query: String) throws -> [String] {
        let text = "/" + query
        let caret = NSRange(location: text.utf16.count, length: 0)
        let match = try XCTUnwrap(MarkdownCompletion(in: text, selection: caret))
        return MarkdownCatalog().choices(for: match).compactMap { $0.action?.rawValue ?? $0.command?.rawValue }
    }
}
