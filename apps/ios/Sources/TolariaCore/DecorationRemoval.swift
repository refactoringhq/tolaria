import Foundation

/// A deletion can leave a space just inside several delimiters at once.
/// Move closing marks before that space and opening marks after it. Work
/// against the original UTF-16 ranges, preserving the existing nesting order.
struct DecorationRemoval {
    let span: NSRange
    let source: NSString

    func shifted(_ wrappers: [MarkdownToken], inserting text: String, retaining remainder: String) -> MarkdownEdit? {
        var edges = Boundaries(span: span, source: source, inserted: text)
        for token in wrappers.reversed() where !token.emphasis.isEmpty {
            edges.include(token)
        }
        guard edges.retained == remainder else { return nil }
        return edges.edit
    }

    private struct Boundaries {
        let span: NSRange
        let source: NSString
        let inserted: String
        var left: Int
        var right: Int
        var opening = ""
        var closing = ""

        init(span: NSRange, source: NSString, inserted: String) {
            self.inserted = inserted
            self.span = span
            self.source = source
            left = span.location
            right = NSMaxRange(span)
        }

        var retained: String { closing + opening }

        mutating func include(_ token: MarkdownToken) {
            if NSMaxRange(token.content) > NSMaxRange(span) { includeOpening(token) }
            if token.content.location < span.location { includeClosing(token) }
        }

        private mutating func includeOpening(_ token: MarkdownToken) {
            if token.content.location == left, inserted.isEmpty {
                left = token.range.location
            } else if token.range.location >= span.location, token.content.location <= NSMaxRange(span) {
                opening = substring(token.range.location, token.content.location) + opening
            }
        }

        private mutating func includeClosing(_ token: MarkdownToken) {
            let end = NSMaxRange(token.content)
            let limit = NSMaxRange(token.range)
            if end == right, inserted.isEmpty {
                right = limit
            } else if end >= span.location, limit <= NSMaxRange(span) {
                closing += substring(end, limit)
            }
        }

        var edit: MarkdownEdit? {
            let open = substring(left, span.location) + opening
            let close = closing + substring(NSMaxRange(span), right)
            let start = close.isEmpty || !inserted.isEmpty ? left : beforeSpaces(left)
            let end = open.isEmpty ? right : afterSpaces(right)
            guard start < left || end > right else { return nil }
            let spaces = substring(start, left) + substring(right, end)
            return MarkdownEdit(NSRange(start..<end), inserted + close + spaces + open)
        }

        private func substring(_ start: Int, _ end: Int) -> String {
            source.substring(with: NSRange(start..<end))
        }

        private func beforeSpaces(_ position: Int) -> Int {
            let range = NSRange(0..<position)
            let word = source.rangeOfCharacter(from: .whitespaces.inverted, options: .backwards, range: range)
            return word.location == NSNotFound ? 0 : NSMaxRange(word)
        }

        private func afterSpaces(_ position: Int) -> Int {
            let range = NSRange(position..<source.length)
            let word = source.rangeOfCharacter(from: .whitespaces.inverted, options: [], range: range)
            return word.location == NSNotFound ? source.length : word.location
        }
    }
}
