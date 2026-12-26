import Foundation

/// Delimiters and diagram payloads are structural. Use the document parser's
/// boundaries for both highlighting matches and editing the original source.
struct FenceSearchSurface {
    private let blocks: [MarkdownSourceBlock]
    var ranges: [Int: NSRange] {
        Dictionary(uniqueKeysWithValues: blocks.map { ($0.range.location, $0.range) })
    }

    init(_ text: String, rich: Bool) {
        guard rich, text.contains("```") || text.contains("~~~") || text.contains("$$") else {
            blocks = []
            return
        }
        blocks = MarkdownBlocks(text).sources
    }

    /// Split the search at formulas without changing UTF-16 offsets. Dollar
    /// signs in inline code, code blocks and link destinations stay literal.
    static func maskEquations(in visible: NSMutableString, tokens: [MarkdownToken]) {
        let text = visible as String
        guard text.contains("$"), let pattern = ReadingEquation.pattern else { return }
        var literal = IndexSet()
        for token in tokens where [.code, .fence, .link].contains(token.kind) {
            literal.insert(integersIn: token.range.location..<NSMaxRange(token.range))
        }
        let full = NSRange(location: 0, length: visible.length)
        for match in pattern.matches(in: text, range: full) {
            let span = match.range
            guard !literal.contains(span.location),
                  MarkdownSyntax.validMath(visible.substring(with: match.range(at: 2))) else { continue }
            visible.replaceCharacters(in: span, with: String(repeating: "\n", count: span.length))
        }
    }

    // Each gap retains the newline separating it from the next paragraph.
    // Large opaque drawings cost a single gap, regardless of payload size.
    var hidden: [NSRange] {
        blocks.flatMap { block -> [NSRange] in
            guard block.kind == .code else { return [block.range] }
            let start = block.bodyRange.location
            let end = NSMaxRange(block.bodyRange)
            return [NSRange(location: block.range.location, length: start - block.range.location),
                    NSRange(location: end, length: NSMaxRange(block.range) - end)]
        }
    }

    // Both sequences are processed back to front. Decide how long a fence
    // must be only after all edits in its body, including adjacent deletions.
    func protecting(_ changes: [MarkdownEdit], in source: String) -> [MarkdownEdit]? {
        guard !blocks.isEmpty else { return changes }
        var pending = changes[...]
        var result: [MarkdownEdit] = []
        for block in blocks.reversed() {
            while let next = pending.first, next.range.location >= NSMaxRange(block.range) {
                result.append(pending.removeFirst())
            }
            let group = pending.prefix { NSMaxRange($0.range) > block.range.location }
            guard !group.isEmpty else { continue }
            guard block.kind == .code, group.allSatisfy({ NSIntersectionRange($0.range, block.bodyRange) == $0.range })
            else { return nil }
            if let widened = block.widened(for: group, in: source) {
                result.append(widened)
            } else {
                result.append(contentsOf: group)
            }
            pending.removeFirst(group.count)
        }
        result.append(contentsOf: pending)
        return result
    }
}
