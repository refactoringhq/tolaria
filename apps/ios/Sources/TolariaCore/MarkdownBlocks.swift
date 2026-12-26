import Foundation

/// A document snapshot and its supported blocks. A draft can only write back
/// through the snapshot that produced it, even when two documents look alike.
struct MarkdownBlocks {
    private let snapshot: String
    private(set) var tables: [MarkdownTable] = []
    private(set) var sources: [MarkdownSourceBlock] = []

    init(_ text: String) {
        snapshot = text
        let lines = BlockLine.lines(text)
        var index = 0
        while index < lines.count { index = consume(lines, at: index) }
    }

    private mutating func consume(_ lines: [BlockLine], at index: Int) -> Int {
        if let end = Self.literalEnd(lines, at: index) { return end }
        if let fence = BlockFence(lines[index]) { return consume(fence, in: lines, at: index) }
        guard let result = MarkdownTable.read(lines, at: index) else { return index + 1 }
        if let table = result.table { tables.append(table) }
        return result.next
    }

    private mutating func consume(_ fence: BlockFence, in lines: [BlockLine], at index: Int) -> Int {
        let end = fence.end(in: lines, after: index)
        guard end < lines.endIndex else { return end }
        if let source = MarkdownSourceBlock(fence: fence, lines: lines[index...end]) {
            sources.append(source)
        }
        return end + 1
    }

    /// A snapshot ending at the caret may have an unfinished fence or an
    /// HTML region. Return should insert a literal line break in either case.
    static func endsInLiteral(_ prefix: Substring) -> Bool {
        guard prefix.contains("$$") || prefix.contains("<") else { return false }
        let lines = BlockLine.lines(String(prefix))
        var index = 0
        while index < lines.count {
            guard let end = lastLiteralLine(lines, at: index) else {
                index += 1
                continue
            }
            if end >= lines.count - 1 { return true }
            index = end + 1
        }
        return false
    }

    private static func lastLiteralLine(_ lines: [BlockLine], at index: Int) -> Int? {
        if let end = literalEnd(lines, at: index) { return end - 1 }
        return BlockFence(lines[index])?.end(in: lines, after: index)
    }

    private static func opens(_ tag: String, in source: String) -> Bool {
        guard source.hasPrefix(tag) else { return false }
        guard tag != "<!--", let next = source.dropFirst(tag.count).first else { return true }
        return next == ">" || next.isWhitespace
    }

    private static func literalEnd(_ lines: [BlockLine], at index: Int) -> Int? {
        let start = lines[index].body.lowercased()
        let regions = [("<!--", "-->"), ("<details", "</details>"), ("<pre", "</pre>"),
                       ("<script", "</script>"), ("<style", "</style>"), ("<table", "</table>"),
                       ("<textarea", "</textarea>")]
        guard let region = regions.first(where: { opens($0.0, in: start) }) else { return nil }
        let end = lines[index...].firstIndex { $0.raw.lowercased().contains(region.1) }
        return end.map { $0 + 1 } ?? lines.endIndex
    }

    func matches(_ text: String) -> Bool { snapshot.utf8.elementsEqual(text.utf8) }

    func edit(_ draft: MarkdownTable, in text: String) -> MarkdownEdit? {
        guard tables.contains(where: { $0.id == draft.id }) else { return nil }
        return replace(draft.range, content: draft.rendered, in: text)
    }

    func edit(_ draft: MarkdownSourceBlock, in text: String) -> MarkdownEdit? {
        guard sources.contains(where: { $0.id == draft.id }) else { return nil }
        return replace(draft.range, content: draft.rendered, in: text)
    }

    private func replace(_ range: NSRange, content: String?, in text: String) -> MarkdownEdit? {
        guard let content, matches(text), let span = Range(range, in: snapshot) else { return nil }
        guard !snapshot[span].utf8.elementsEqual(content.utf8) else { return nil }
        return MarkdownEdit(range, content)
    }
}

/// Keep physical line endings out of replacement ranges. This avoids changing
/// the next paragraph or normalizing mixed line endings on unrelated lines.
struct BlockLine {
    let raw: String
    let ending: String
    let offset: Int
    var indent: String { String(raw.prefix(while: { $0 == " " })) }
    var body: Substring { raw.drop(while: { $0 == " " }) }
    var eligible: Bool { indent.count <= 3 && body.first?.isWhitespace == false }

    static func lines(_ text: String) -> [Self] {
        let parts = text.split(omittingEmptySubsequences: false, whereSeparator: \.isNewline)
        var offset = 0
        return parts.map { part in
            let end = part.endIndex
            let ending = end == text.endIndex ? "" : String(text[end])
            let line = Self(raw: String(part), ending: ending, offset: offset)
            offset += part.utf16.count + ending.utf16.count
            return line
        }
    }

    func range(through end: Self) -> NSRange {
        NSRange(location: offset, length: end.offset + end.raw.utf16.count - offset)
    }
}
