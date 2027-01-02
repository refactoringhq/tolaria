import Foundation

/// A toolbar search is separate from the note. Keep the original text and selection until a choice is made.
struct BlockMenu {
    enum Focus { case editor, filter, none }

    private let source: String
    let selection: NSRange

    init?(_ text: String, _ selection: NSRange) {
        guard Range(selection, in: text) != nil else { return nil }
        source = text
        self.selection = selection
    }

    func matches(_ text: String, _ caret: NSRange) -> Bool {
        selection == caret && source.utf8.elementsEqual(text.utf8)
    }

    func focus(in text: String, selection: NSRange, editing: Bool) -> Focus {
        guard editing else { return .none }
        return matches(text, selection) ? .filter : .editor
    }

    func insertion(_ action: MarkdownAction) -> MarkdownEdit {
        action.edit(in: source, selection: insertionPoint)
    }

    /// The visible end of a selection can precede a hidden destination and several closing delimiters.
    var insertionPoint: NSRange {
        let end = NSMaxRange(selection)
        guard end > 0 else { return selection }
        let tokens = MarkdownSyntax.tokens(in: source, editor: true)
        let containing = tokens.filter {
            $0.isInline && NSLocationInRange(end - 1, $0.range) && NSMaxRange($0.content) < NSMaxRange($0.range)
        }
        let inlineEnd = containing.map { NSMaxRange($0.range) }.max() ?? end
        let hasLinks = source.contains("](") || source.contains("![[")
        let outerEnd = hasLinks ? PictureDelimiters(source as NSString, syntax: tokens).linkEnd(for: selection) : nil
        let offset = max(inlineEnd, outerEnd ?? end)
        return NSRange(location: offset, length: 0)
    }

    var callout: MarkdownEdit {
        let start = (source as NSString).lineRange(for: selection).location
        return MarkdownEdit(NSRange(location: start, length: 0), "> [!TIP] ")
    }

    static func frame(near caret: CGRect, in bounds: CGRect, tablet: Bool, height: CGFloat) -> CGRect {
        let width = min(275, max(0, bounds.width - 16))
        let left = min(max(bounds.minX + 8, caret.minX), bounds.maxX - width - 8)
        let space = max(0, bounds.height - 16)
        let desired = min(height, tablet ? 380 : 300, space)
        let below = max(0, bounds.maxY - caret.maxY - 14)
        let above = max(0, caret.minY - bounds.minY - 14)
        let opensAbove = below < desired && above > below
        let actual = min(desired, max(min(104, space), opensAbove ? above : below))
        let origin = opensAbove ? caret.minY - actual - 6 : caret.maxY + 6
        let top = min(max(bounds.minY + 8, origin), bounds.maxY - actual - 8)
        return CGRect(x: left, y: top, width: width, height: actual)
    }

    static func choices(
        _ filter: String, label: (MarkdownAction) -> String, commandLabel: (MarkdownSlashCommand) -> String,
        displayTitle: (MarkdownAction) -> String? = { _ in nil }
    ) -> [MarkdownChoice] {
        let query = filter.folded
        return BlockMenu.Item.order.compactMap { item in
            switch item {
            case .action(let action):
                let title = label(action)
                let words = [title, action.completionAliases, displayTitle(action) ?? ""].joined(separator: " ").folded
                guard query.isEmpty || words.contains(query) else { return nil }
                return MarkdownChoice(trigger: .slash, title: title, insertion: "", action: action)
            case .command(let command):
                return command.choice(matching: query, title: commandLabel(command))
            }
        }
    }

    private enum Item {
        case action(MarkdownAction)
        case command(MarkdownSlashCommand)

        static let order: [Self] = [
            .action(.paragraph), .action(.heading2), .action(.taskList), .action(.bulletList),
            .action(.orderedList), .action(.quote), .command(.callout), .action(.codeBlock),
            .action(.table), .action(.mathBlock), .action(.mermaid), .action(.divider),
            .command(.linkToNote), .action(.date), .action(.time), .action(.heading1),
            .action(.datetime), .action(.whiteboard), .action(.heading3), .action(.heading4),
            .action(.heading5), .action(.heading6), .command(.examples), .command(.previousBlock),
            .command(.nextBlock)
        ]
    }
}

private extension MarkdownAction {
    var completionAliases: String {
        if let level = Self.headings.firstIndex(of: self) {
            return "h\(level + 1) heading \(level + 1)" + (self == .heading2 ? " section" : "")
        }
        let keywords: [Self: String] = [
            .paragraph: "text normal", .bulletList: "bullet unordered list", .taskList: "todo task check list",
            .orderedList: "numbered ordered list", .quote: "blockquote quote", .divider: "divider rule separator line",
            .mathBlock: "math equation latex", .codeBlock: "code block", .table: "table",
            .mermaid: "mermaid diagram flowchart", .whiteboard: "whiteboard canvas drawing tldraw",
            .date: "date today", .time: "time clock", .datetime: "datetime timestamp"
        ]
        return keywords[self] ?? rawValue
    }
}
