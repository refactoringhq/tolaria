import Foundation
#if canImport(CoreGraphics)
import CoreGraphics
#endif

/// A display-only token. TextKit can deemphasize punctuation without removing source bytes.
struct MarkdownToken: Equatable {
    enum Kind: Equatable {
        case heading(Int), task(Bool), marker, quote, rule, fence, spacer
        case bold, italic, boldItalic, code, strike, highlight, link, math
    }

    let kind: Kind
    let range: NSRange
    let content: NSRange
    var target: String?

    func containsSelection(_ selection: NSRange) -> Bool {
        if selection.location >= content.location && NSMaxRange(selection) <= NSMaxRange(content) { return true }
        guard selection == range else { return false }
        return !emphasis.isEmpty
    }

    private static let quotedMarkup = try? NSRegularExpression(
        pattern: #"^((?:>\s*)*)(?:(?:[-+*](?:[ \t]+\[[xX ]\])?|[0-9]{1,9}[.)]|#{1,6})(?:\s+|$))?"#
    )

    /// Structural punctuation belongs to the paragraph, outside its searchable inline text.
    func paragraphPrefix(in source: NSString) -> NSRange? {
        func quotedLength(_ remainder: NSRange) -> Int {
            let text = source as String
            guard let match = Self.quotedMarkup?.firstMatch(in: text, range: remainder) else { return 0 }
            let start = NSMaxRange(match.range(at: 1))
            let content = NSRange(location: start, length: NSMaxRange(remainder) - start)
            if MarkdownSyntax.rule?.firstMatch(in: text, range: content) != nil { return remainder.length }
            return match.range.length
        }

        switch kind {
        case .task, .marker, .quote, .rule:
            var start = 0
            var end = 0
            source.getLineStart(&start, end: nil, contentsEnd: &end, for: range)
            var cursor = min(NSMaxRange(range), end)
            while cursor < end, let scalar = UnicodeScalar(source.character(at: cursor)),
                  scalar.properties.isWhitespace { cursor += 1 }
            if kind == .quote {
                cursor += quotedLength(NSRange(location: cursor, length: end - cursor))
            }
            return NSRange(location: start, length: cursor - start)
        default:
            return nil
        }
    }
}

/// The marker stays in the source while a native button covers its rendered bounds.
struct MarkdownTaskMarker: Equatable {
    static let targetSize: CGFloat = 44
    static let rowHeight: CGFloat = 36
    let range: NSRange
    let checked: Bool
    let label: String

    init?(_ token: MarkdownToken, in source: NSString) {
        guard case .task(let checked) = token.kind, NSMaxRange(token.range) <= source.length else { return nil }
        self.checked = checked
        range = token.range
        let line = source.lineRange(for: token.range)
        let start = NSMaxRange(token.range)
        let span = NSRange(location: start, length: NSMaxRange(line) - start)
        label = source.substring(with: span).trimmingCharacters(in: .whitespacesAndNewlines)
    }

    func buttonFrame(over prefix: CGRect) -> CGRect {
        let size = Self.targetSize
        let height = Self.rowHeight
        return CGRect(x: prefix.maxX - size, y: prefix.midY - height / 2, width: size, height: height)
    }
}

enum MarkdownSyntax {
    private struct BlockState {
        let inlineOnly: IndexSet
        var fence: String?
    }

    static func tokens(
        in text: String, inlineOnly: IndexSet = [], fenced: [Int: NSRange] = [:],
        editor: Bool = false
    ) -> [MarkdownToken] {
        let source = text as NSString
        var output: [MarkdownToken] = []
        let equations = editor ? EquationParser(source: source).displayBlocks() : [:]
        let blocks = completeBlocks(in: source, fenced: fenced, equations: equations)
        var state = BlockState(inlineOnly: inlineOnly)
        var index = 0
        while index < source.length {
            // A complete block from the document parser takes precedence over
            // any unmatched example delimiter in an earlier literal region.
            if let block = blocks[index] {
                output.append(block)
                state.fence = nil
                index = NSMaxRange(source.lineRange(for: block.range))
                continue
            }
            let line = source.lineRange(for: NSRange(location: index, length: 0))
            let block = blockToken(in: text, line, state: &state)
            if let block { output.append(block) }
            if block?.kind != .fence {
                let start = block?.paragraphPrefix(in: source).map(NSMaxRange) ?? index
                output += inlineTokens(in: text, NSRange(start..<NSMaxRange(line)), editor: editor)
            }
            index = NSMaxRange(line)
        }
        return output
    }

    private typealias BlockTokens = [Int: MarkdownToken]
    private typealias FenceRanges = [Int: NSRange]

    private static func completeBlocks(
        in source: NSString, fenced: FenceRanges, equations: BlockTokens
    ) -> BlockTokens {
        var blocks = equations
        for (index, range) in fenced {
            let whole = source.lineRange(for: range)
            blocks[index] = MarkdownToken(kind: .fence, range: whole, content: whole)
        }
        return blocks
    }

    private struct EquationParser {
        let source: NSString

        func displayBlocks() -> BlockTokens {
            guard source.contains("$$") else { return [:] }
            var entries = BlockTokens()
            for block in MarkdownBlocks(source as String).sources where block.kind == .math && !block.content.isEmpty {
                var end = NSMaxRange(block.bodyRange)
                if let last = source.substring(with: block.bodyRange).last, last.isNewline {
                    end -= last.utf16.count
                }
                let content = NSRange(block.bodyRange.location..<end)
                entries[block.range.location] = MarkdownToken(kind: .math, range: block.range, content: content)
            }
            return entries
        }

        // Persisted equations can be followed by punctuation or the end of the line.
        // Leave the whitespace trigger for typing rules outside the editor unchanged.
        func append(line: NSRange, to tokens: inout [MarkdownToken]) {
            for match in ReadingEquation.pattern?.matches(in: source as String, range: line) ?? [] {
                let item = MarkdownToken(kind: .math, range: match.range, content: match.range(at: 2))
                guard hasEquationBoundaries(item),
                      MarkdownSyntax.accepts(item, in: source, tokens: tokens) else { continue }
                tokens.append(item)
            }
        }

        private func hasEquationBoundaries(_ item: MarkdownToken) -> Bool {
            let end = NSMaxRange(item.range)
            if end < source.length, (48...57).contains(source.character(at: end)) { return false }
            return source.rangeOfComposedCharacterSequences(for: item.range) == item.range
                && source.rangeOfComposedCharacterSequences(for: item.content) == item.content
        }
    }

    private static let spacer = try? NSRegularExpression(pattern: #"^[ \t]*(?:\r\n|\n|\r)$"#)
    private static let fenceStart = try? NSRegularExpression(pattern: #"^ {0,3}(`{3,}|~{3,})"#)
    private static let heading = try? NSRegularExpression(pattern: #"^ {0,3}(#{1,6})[ \t]+(.*)"#)
    private static let task = try? NSRegularExpression(pattern: #"^[ \t]*([-+*][ \t]+\[([xX ])\])(?:\s|$)"#)
    private static let prefix = try? NSRegularExpression(pattern: #"^[ \t]*(>|[-*+]|[0-9]{1,9}[.)])\s"#)
    fileprivate static let rule = try? NSRegularExpression(
        pattern: #"^ {0,3}(?:(?:-[ \t]*){3,}|(?:_[ \t]*){3,}|(?:\*[ \t]*){3,})\s*$"#
    )

    private static func blockToken(in text: String, _ line: NSRange, state: inout BlockState) -> MarkdownToken? {
        guard !state.inlineOnly.contains(line.location) else { return nil }
        if inFence(text, line, state: &state) {
            return MarkdownToken(kind: .fence, range: line, content: line)
        }
        if spacer?.firstMatch(in: text, range: line) != nil {
            return MarkdownToken(kind: .spacer, range: line, content: line)
        }
        if let match = heading?.firstMatch(in: text, range: line) {
            let level = match.range(at: 1).length
            return MarkdownToken(kind: .heading(level), range: match.range, content: match.range(at: 2))
        }
        if let match = task?.firstMatch(in: text, range: line) {
            let mark = match.range(at: 2)
            let checked = (text as NSString).substring(with: mark) != " "
            return MarkdownToken(kind: .task(checked), range: match.range(at: 1), content: mark)
        }
        return blockMarker(in: text, line)
    }

    private static func inFence(_ text: String, _ line: NSRange, state: inout BlockState) -> Bool {
        guard let match = fenceStart?.firstMatch(in: text, range: line) else { return state.fence != nil }
        let source = text as NSString
        let marker = source.substring(with: match.range(at: 1))
        let remainder = NSRange(location: NSMaxRange(match.range), length: line.length - match.range.length)
        let suffix = source.substring(with: remainder).trimmingCharacters(in: .whitespacesAndNewlines)
        guard let active = state.fence else {
            guard marker.first != "`" || !suffix.contains("`") else { return false }
            state.fence = marker
            return true
        }
        if marker.hasPrefix(active), suffix.isEmpty {
            state.fence = nil
        }
        return true
    }

    private static func blockMarker(in text: String, _ line: NSRange) -> MarkdownToken? {
        if rule?.firstMatch(in: text, range: line) != nil {
            return MarkdownToken(kind: .rule, range: line, content: line)
        }
        guard let match = prefix?.firstMatch(in: text, range: line) else { return nil }
        let span = match.range(at: 1)
        let quote = (text as NSString).substring(with: span) == ">"
        return MarkdownToken(kind: quote ? .quote : .marker, range: span, content: span)
    }

    private struct Rule {
        let kind: MarkdownToken.Kind
        let expression: NSRegularExpression?

        init(_ kind: MarkdownToken.Kind, _ pattern: String) {
            self.kind = kind
            expression = try? NSRegularExpression(pattern: #"(?<!\\)"# + pattern)
        }
    }

    // A table escapes the alias separator. The backslash belongs to the separator.
    static let wikiLinkPattern = #"\[\[([^\]\r\n|]+?)(?:\\?\|([^\]\r\n]+))?\]\]"#

    private static let linkRules = [
        Rule(.link, wikiLinkPattern),
        Rule(.link, #"\[((?:\\[^\r\n]|[^\]\\\r\n])+)\]\(((?:[^()\r\n]|\([^()\r\n]*\))+)\)"#)
    ]

    private static let inlineRules = [
        Rule(.strike, #"~~([^~\r\n]+)~~"#),
        Rule(.highlight, #"==((?!\s)[^=\r\n]+?)(?<!\s)=="#),
        Rule(.math, #"(?<!\$)\$((?!\s)(?:\\[^\r\n]|[^\\$\r\n])+?)(?<!\s)\$(?=[ \t])"#)
    ]

    private static func inlineTokens(in text: String, _ line: NSRange, editor: Bool) -> [MarkdownToken] {
        var tokens = InlineCode.tokens(in: text, line: line)
        append(linkRules, in: text, line: line, to: &tokens)
        if editor { EquationParser(source: text as NSString).append(line: line, to: &tokens) }
        NestedEmphasis.append(in: text, line: line, to: &tokens, allowLinks: editor)
        append(inlineRules, in: text, line: line, to: &tokens)
        // Outer wrappers precede their children for rendering and rich Find.
        return tokens.sorted { $0.range.location < $1.range.location }
    }

    private static func append(_ rules: [Rule], in text: String, line: NSRange, to tokens: inout [MarkdownToken]) {
        for rule in rules {
            let matches = rule.expression?.matches(in: text, range: line) ?? []
            for match in matches {
                let item = token(rule.kind, match, text as NSString)
                guard accepts(item, in: text as NSString, tokens: tokens) else { continue }
                tokens.append(item)
            }
        }
    }

    static func validMath(_ value: String) -> Bool {
        let prose = #"^[0-9][0-9,]*(?:\.[0-9]+)?[kmbtKMBT%]?(?=[.,)\s]).*(?:[.,]\s|\s[A-Za-z]{2})"#
        return value.range(of: prose, options: .regularExpression) == nil
    }

    private static func accepts(_ item: MarkdownToken, in source: NSString, tokens: [MarkdownToken]) -> Bool {
        if item.kind == .math, !validMath(source.substring(with: item.content)) { return false }
        if !item.emphasis.isEmpty {
            guard source.rangeOfComposedCharacterSequences(for: item.range) == item.range,
                  source.rangeOfComposedCharacterSequences(for: item.content) == item.content else { return false }
        }
        return !tokens.contains { collides($0, item) }
    }

    private static func collides(_ existing: MarkdownToken, _ added: MarkdownToken) -> Bool {
        guard NSIntersectionRange(existing.range, added.range).length > 0 else { return false }
        guard !existing.emphasis.isEmpty, !added.emphasis.isEmpty else { return true }
        return NSIntersectionRange(existing.content, added.range) != added.range &&
            NSIntersectionRange(added.content, existing.range) != existing.range
    }

    private static func token(
        _ kind: MarkdownToken.Kind,
        _ match: NSTextCheckingResult,
        _ source: NSString
    ) -> MarkdownToken {
        let first = match.range(at: 1)
        guard kind == .link else { return MarkdownToken(kind: kind, range: match.range, content: first) }
        let second = match.range(at: 2)
        let wiki = source.substring(with: match.range).hasPrefix("[[")
        let label = wiki && second.location != NSNotFound ? second : first
        let destination = source.substring(with: wiki ? first : second)
        return MarkdownToken(kind: kind, range: match.range, content: label, target: destination)
    }
}
