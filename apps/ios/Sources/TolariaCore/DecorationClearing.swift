import Foundation

/// Several removals can leave just the spaces between words. Replacing the
/// complete wrapper once avoids two edits trying to move the same space.
struct DecorationClearing {
    struct Result {
        let start: Int
        let edit: MarkdownEdit
    }

    let text: NSString
    let matches: ArraySlice<NSTextCheckingResult>

    let gaps: [NSRange]
    let starts: [Int]

    func clearing(_ wrappers: [MarkdownToken], containing span: NSRange) -> Result? {
        for token in wrappers where !token.emphasis.isEmpty && NSIntersectionRange(token.content, span) == span {
            let lower = visibleOffset(token.range.location)
            let upper = visibleOffset(NSMaxRange(token.range))
            if let edit = cleared(token, visible: NSRange(lower..<upper)) { return edit }
        }
        return nil
    }

    private func visibleOffset(_ position: Int) -> Int {
        var lower = 0
        var upper = gaps.count
        while lower < upper {
            let middle = (lower + upper) / 2
            if NSMaxRange(gaps[middle]) <= position { lower = middle + 1 } else { upper = middle }
        }
        guard lower > 0 else { return position }
        return position - NSMaxRange(gaps[lower - 1]) + starts[lower - 1]
    }

    private func cleared(_ token: MarkdownToken, visible: NSRange) -> Result? {
        var end = NSMaxRange(visible)
        var first = matches.endIndex
        var gaps: [String] = []
        for match in matches.reversed() {
            if NSMaxRange(match.range) <= visible.location { break }
            let start = NSMaxRange(match.range)
            guard start <= end, match.range.location >= visible.location,
                  let gap = spaces(start, end) else { return nil }
            gaps.append(gap)
            end = match.range.location
            first -= 1
        }
        guard first < matches.endIndex, let prefix = spaces(visible.location, end) else { return nil }
        let remaining = prefix + gaps.reversed().joined()
        guard !remaining.isEmpty else { return nil }
        return Result(start: first, edit: MarkdownEdit(token.range, remaining))
    }

    private func spaces(_ start: Int, _ end: Int) -> String? {
        let range = NSRange(start..<end)
        let other = text.rangeOfCharacter(from: .whitespaces.inverted, options: [], range: range)
        return other.location == NSNotFound ? text.substring(with: range) : nil
    }
}
