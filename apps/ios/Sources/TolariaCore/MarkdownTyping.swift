import Foundation

/// Wait for UITextView to commit the typed character before substituting a
/// suffix. A stale selection, marked range or replacement cancels the proposal.
struct MarkdownTyping {
    private struct Proposal {
        let expected: String
        let position: Int
        let edit: MarkdownEdit
    }

    private var pending: Proposal?
    private var literal: String?

    mutating func cancel() {
        pending = nil
        literal = nil
    }

    mutating func observe(_ source: String, at caret: NSRange, inserting text: String) {
        let escaped = literal
        cancel()
        guard caret.length == 0, text == ">" || text == "-", let selection = MarkdownSelection(caret, in: source) else {
            return
        }
        let line = selection.before.suffix(4)
        guard let pair = Self.arrows.first(where: { (line + text).hasSuffix($0.sequence) }) else { return }
        if pair.sequence == "<->", escaped?.utf8.elementsEqual(source.utf8) == true { return }
        let end = caret.location + 1
        let range = NSRange(location: end - pair.sequence.utf16.count, length: pair.sequence.utf16.count)
        guard Self.permitted(range, at: selection) else { return }
        let expected = MarkdownEdit(caret, text).applying(to: source)
        pending = Proposal(expected: expected, position: end, edit: MarkdownEdit(range, pair.result))
    }

    mutating func consume(_ selection: MarkdownSelection?) -> MarkdownEdit? {
        defer { pending = nil }
        guard let pending, let selection, selection.content.isEmpty, selection.range.location == pending.position,
              pending.expected.utf8.elementsEqual(selection.content.base.utf8) else { return nil }
        if pending.edit.replacement == "<-" { literal = pending.edit.applying(to: pending.expected) }
        return pending.edit
    }

    private static let arrows: [(sequence: String, result: String)] = [
        ("\\<->", "<->"), ("\\->", "->"), ("\\<-", "<-"),
        ("<->", "↔"), ("←>", "↔"), ("->", "→"), ("<-", "←")
    ]

    private static func permitted(_ range: NSRange, at selection: MarkdownSelection) -> Bool {
        let text = selection.content.base as NSString
        let line = text.lineRange(for: NSRange(location: range.location, length: 0))
        let prefix = text.substring(with: NSRange(location: line.location, length: range.location - line.location))
        guard !prefix.hasPrefix("    "), !prefix.hasPrefix("\t"), !InlineCode.unfinished(prefix)
        else { return false }
        let excluded: [MarkdownToken.Kind] = [.code, .fence, .link, .math]
        return !MarkdownSyntax.tokens(in: selection.content.base, editor: true).contains { token in
            excluded.contains(token.kind) && NSIntersectionRange(token.range, range).length > 0
        }
    }
}

extension MarkdownAction {
    static func active(in current: MarkdownSelection?, tokens: [MarkdownToken]) -> Set<Self> {
        guard let current else { return [] }
        let selection = current.range
        let source = current.content.base as NSString
        let line = source.lineRange(for: selection)
        let styles = Set(tokens.flatMap { token -> [Self] in
            guard NSIntersectionRange(token.range, line).length > 0 else { return [] }
            if let block = blockStyle(token, source: source) { return [block] }
            guard token.containsSelection(selection) else { return [] }
            if token.kind == .boldItalic { return [.bold, .italic] }
            return inlineStyle(token, source: source).map { [$0] } ?? []
        })
        guard let parsed = EmphasisSelection(current, tokens: tokens) else { return styles }
        return styles.subtracting(Emphasis.all.actions).union(parsed.common.actions)
    }

    private static func blockStyle(_ token: MarkdownToken, source: NSString) -> Self? {
        switch token.kind {
        case .heading(let level): return headings[level - 1]
        case .task: return .taskList
        case .quote: return .quote
        case .marker:
            let marker = source.substring(with: token.range).trimmingCharacters(in: .whitespaces)
            return marker.first?.isNumber == true ? .orderedList : .bulletList
        default: return nil
        }
    }

    private static func inlineStyle(_ token: MarkdownToken, source: NSString) -> Self? {
        switch token.kind {
        case .bold: return .bold
        case .italic: return .italic
        case .code: return .code
        case .strike: return .strikethrough
        case .highlight: return .highlight
        case .link: return source.substring(with: token.range).hasPrefix("[[") ? .wikilink : .link
        default: return nil
        }
    }
}
