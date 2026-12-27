import Foundation

/// Parse a connected group of asterisk runs from left to right. At a shared
/// edge, one run can close before the next opens, as in **wa***ter***fall**.
enum NestedEmphasis {
    private struct Pattern {
        let kind: MarkdownToken.Kind
        let outer: NSRegularExpression?
        let inner: NSRegularExpression?

        init(_ kind: MarkdownToken.Kind, outside: String, inside: String? = nil) {
            self.kind = kind
            let plain = #"[^*\r\n]"#
            let nested = (inside ?? "") + #"((?!\s)[^*\r\n]+(?<![\\\s]))"# + (inside ?? "")
            let mixed = plain + "*" + nested + "(?:" + plain + "+" + nested + ")*" + plain + "*"
            let content = inside == nil ? plain + "+" : mixed
            let pair = outside + #"((?!\s)"# + content + #"(?<![\\\s]))"# + outside
            outer = try? NSRegularExpression(pattern: pair)
            inner = inside.flatMap { _ in try? NSRegularExpression(pattern: nested) }
        }

        func tokens(_ text: String, _ match: NSTextCheckingResult) -> [MarkdownToken] {
            let body = match.range(at: 1)
            let pairs = inner?.matches(in: text, range: body) ?? []
            if pairs.first?.range == body { return [] }
            let children = pairs.map { MarkdownToken(kind: .boldItalic, range: $0.range, content: $0.range(at: 1)) }
            let parent = MarkdownToken(kind: kind, range: match.range, content: body)
            return [parent] + children
        }
    }

    private static let starts = try? NSRegularExpression(pattern: #"(?<![\\*])\*+"#)
    private static let patterns = [
        Pattern(.bold, outside: #"\*\*"#, inside: #"(?<!\\)\*"#),
        Pattern(.italic, outside: #"\*"#, inside: #"(?<!\\)\*\*"#),
        Pattern(.boldItalic, outside: #"\*{3}"#),
        Pattern(.bold, outside: #"\*\*"#),
        Pattern(.italic, outside: #"\*"#)
    ]

    static func append(in text: String, line: NSRange, to tokens: inout [MarkdownToken], allowLinks: Bool) {
        let source = text as NSString
        let end = NSMaxRange(line)
        var cursor = line.location
        for match in starts?.matches(in: text, range: line) ?? [] where match.range.location >= cursor {
            let group = sequence(text, from: match.range.location, until: end)
            guard let first = group.first else { continue }
            let whole = group.reduce(first.range) { NSUnionRange($0, $1.range) }
            guard !tokens.contains(where: { overlaps($0, whole: whole, group: group, allowLinks: allowLinks) }),
                  group.allSatisfy({ valid($0, in: source) }) else { continue }
            cursor = NSMaxRange(whole)
            tokens += group
        }
    }

    private static func overlaps(_ item: MarkdownToken, whole: NSRange, group: [MarkdownToken],
                                 allowLinks: Bool) -> Bool {
        guard NSIntersectionRange(item.range, whole).length > 0 else { return false }
        guard allowLinks, item.kind == .link else { return true }
        return group.contains { wrapper in
            NSIntersectionRange(item.range, wrapper.range).length > 0 &&
                NSIntersectionRange(item.range, wrapper.content) != item.range
        }
    }

    private static func sequence(_ text: String, from start: Int, until end: Int) -> [MarkdownToken] {
        var index = start
        var result: [MarkdownToken] = []
        while index < end, (text as NSString).character(at: index) == 42 {
            let runs = next(text, in: NSRange(index..<end))
            guard let parent = runs.first else { return [] }
            result += runs
            index = NSMaxRange(parent.range)
        }
        return result
    }

    private static func next(_ text: String, in range: NSRange) -> [MarkdownToken] {
        for pattern in patterns {
            guard let match = pattern.outer?.firstMatch(in: text, options: .anchored, range: range) else { continue }
            let tokens = pattern.tokens(text, match)
            if !tokens.isEmpty { return tokens }
        }
        return []
    }

    private static func valid(_ token: MarkdownToken, in source: NSString) -> Bool {
        source.rangeOfComposedCharacterSequences(for: token.range) == token.range &&
            source.rangeOfComposedCharacterSequences(for: token.content) == token.content
    }
}
