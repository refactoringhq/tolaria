import Foundation

enum EditorDisplay {
    static func title(in text: String, tokens: [MarkdownToken]? = nil) -> String? {
        let syntax = tokens ?? MarkdownSyntax.tokens(in: text)
        guard let heading = syntax.first(where: { $0.kind == .heading(1) }),
              let range = Range(heading.content, in: text) else { return nil }
        guard let label = NotePreview("# " + text[range]).heading, !label.isEmpty else { return nil }
        return label
    }

    /// Keep a collapsed insertion point out of invisible delimiters and link destinations.
    static func caret(_ offset: Int, previous: Int, tokens: [MarkdownToken]) -> Int {
        let forward = offset > previous
        return tokens.reduce(offset) { point, token in
            guard token.hidesSyntax, point > token.range.location, point < NSMaxRange(token.range) else {
                return point
            }
            if point < token.content.location { return forward ? token.content.location : token.range.location }
            if point > NSMaxRange(token.content) {
                return forward ? NSMaxRange(token.range) : NSMaxRange(token.content)
            }
            return point
        }
    }

    /// TextKit can place the caret on either side of the invisible closing delimiters.
    static func backspace(_ range: NSRange, in text: String, tokens: [MarkdownToken]) -> MarkdownEdit? {
        guard let bounds = Range(range, in: text), text[bounds].count == 1 else { return nil }
        let end = NSMaxRange(range)
        if let opening = tokens.first(where: { $0.isInline && $0.content.location == end }) {
            return MarkdownEdit(NSRange(location: opening.range.location, length: 0), "")
        }
        return closingEdit(end, in: text, tokens: tokens)
    }

    private static func closingEdit(_ end: Int, in text: String, tokens: [MarkdownToken]) -> MarkdownEdit? {
        guard let span = closingSpan(at: end, tokens: tokens),
              let content = Range(span.content, in: text), !content.isEmpty else { return nil }
        let index = text.index(before: content.upperBound)
        if index == content.lowerBound { return remove(span, in: text, tokens: tokens) }
        let last = NSRange(index..<content.upperBound, in: text)
        if span.kind == .link {
            if span.isBare(in: text), let picture = span.picture(in: text, tokens: tokens) {
                return MarkdownEdit(picture, "")
            }
            if let edit = EditorLinkEdit.adjusted(last, inserting: "", in: text, tokens: tokens) {
                return edit
            }
        }
        guard end > NSMaxRange(span.content) else { return nil }
        return MarkdownEdit(last, "")
    }

    private static func closingSpan(at end: Int, tokens: [MarkdownToken]) -> MarkdownToken? {
        var point = end
        var span: MarkdownToken?
        for token in tokens where token.isInline {
            guard NSMaxRange(token.content) <= point, point <= NSMaxRange(token.range) else { continue }
            span = token
            point = NSMaxRange(token.content)
        }
        return span
    }

    private static func remove(_ token: MarkdownToken, in text: String, tokens: [MarkdownToken]) -> MarkdownEdit {
        var whole = token.picture(in: text, tokens: tokens) ?? token.range
        for parent in tokens.reversed() where parent.isInline && parent.content == whole {
            whole = parent.range
        }
        return MarkdownEdit(whole, "")
    }
}

extension MarkdownToken {
    func picture(in text: String, tokens: [MarkdownToken]) -> NSRange? {
        guard kind == .link, range.location > 0 else { return nil }
        return MarkdownPictures(in: text, syntax: tokens).items.first {
            $0.range.location + 1 == range.location && NSMaxRange($0.range) == NSMaxRange(range)
        }?.range
    }

    func isBare(in text: String) -> Bool {
        isWikilink(in: text as NSString) && content.location == range.location + 2
    }

    var isInline: Bool {
        if case .heading = kind { return false }
        return hidesSyntax
    }

    var hidesSyntax: Bool {
        guard kind != .math, content != range else { return false }
        if case .task = kind { return false }
        return true
    }
}
