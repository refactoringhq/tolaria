import Foundation

extension MarkdownSelection {
    /// Use the same parsed marker as the checkbox and formatting toolbar. This
    /// leaves code fences, rules and non-list lines to the system text input.
    func listReturn(in tokens: [MarkdownToken]) -> MarkdownEdit? {
        guard content.isEmpty else { return nil }
        let source = content.base as NSString
        let line = source.lineRange(for: range)
        guard let marker = tokens.first(where: { $0.isListPrefix(in: line) }),
              NSMaxRange(marker.range) <= range.location,
              let item = ListItem(source: source, line: line, token: marker),
              item.start <= range.location, !MarkdownBlocks.endsInLiteral(before) else { return nil }
        if item.empty { return item.leaveList() }
        guard let sibling = item.sibling else { return nil }
        if marker.kind == .task(true), range.location <= item.labelStart {
            let prefix = NSRange(location: line.location, length: range.location - line.location)
            return MarkdownEdit(prefix, item.indent + sibling + item.newline + source.substring(with: prefix))
        }
        return MarkdownEdit(range, item.newline + item.indent + sibling)
    }
}

private extension MarkdownToken {
    func isListPrefix(in line: NSRange) -> Bool {
        guard NSLocationInRange(range.location, line) else { return false }
        switch kind {
        case .task, .marker: return true
        default: return false
        }
    }
}

private struct ListItem {
    let line: NSRange
    let start: Int
    let labelStart: Int
    let indent: String
    let marker: String
    let newline: String
    let empty: Bool

    init?(source: NSString, line: NSRange, token: MarkdownToken) {
        guard NSMaxRange(token.range) <= NSMaxRange(line) else { return nil }
        let row = source.substring(with: line)
        let text = row.prefix { !$0.isNewline }
        guard !Self.isDivider(text) else { return nil }
        let prefix = String(text.prefix { $0 == " " || $0 == "\t" })
        guard token.range.location == line.location + prefix.utf16.count else { return nil }
        let mark = source.substring(with: token.range)
        let remainder = text.dropFirst(prefix.count + mark.count)
        guard remainder.first == " " || remainder.first == "\t" else { return nil }
        indent = prefix
        marker = mark
        newline = row.hasSuffix("\r\n") ? "\r\n" : "\n"
        self.line = NSRange(location: line.location, length: text.utf16.count)
        start = NSMaxRange(token.range) + 1
        labelStart = NSMaxRange(token.range) + remainder.prefix(while: \.isWhitespace).utf16.count
        empty = labelStart == NSMaxRange(self.line)
    }

    private static func isDivider(_ text: Substring) -> Bool {
        let compact = text.filter { !$0.isWhitespace }
        guard compact.count >= 3, let first = compact.first, first == "*" || first == "-" else { return false }
        return compact.allSatisfy { $0 == first }
    }

    var sibling: String? {
        if let bullet = marker.first, "-+*".contains(bullet) {
            return String(bullet) + (marker.contains("[") ? " [ ] " : " ")
        }
        let digits = marker.dropLast()
        guard let value = Int(digits), (0..<999_999_999).contains(value) else { return nil }
        let next = String(value + 1)
        let padding = String(repeating: "0", count: max(0, digits.count - next.count))
        return padding + next + marker.suffix(1) + " "
    }

    func leaveList() -> MarkdownEdit {
        guard !indent.isEmpty else { return MarkdownEdit(line, "") }
        let depth = indent.hasPrefix("  ") ? 2 : 1
        return MarkdownEdit(line, String(indent.dropFirst(depth)) + marker + " ")
    }
}
