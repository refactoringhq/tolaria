import Foundation

/// A code span ends at a run of exactly the opening length. Keep offsets in
/// the original source so the reader, editor and rich search share a range.
enum InlineCode {
    private static let backticks = try? NSRegularExpression(pattern: "`+")

    static func tokens(in text: String, line: NSRange) -> [MarkdownToken] {
        let runs = backticks?.matches(in: text, range: line).map(\.range) ?? []
        guard runs.count >= 2 else { return [] }
        let source = text as NSString
        var spans = [MarkdownToken]()
        var cursor = line.location
        for (open, close) in pairs(runs, in: source).reversed() where open.location >= cursor {
            let range = NSUnionRange(open, close)
            let inside = NSRange(location: NSMaxRange(open), length: close.location - NSMaxRange(open))
            spans.append(MarkdownToken(kind: .code, range: range, content: unpadded(inside, in: source)))
            cursor = NSMaxRange(close)
        }
        return spans
    }

    // A backslash can escape the first tick of an opening run. It is
    // literal inside code, so a closing run always uses its full length.
    private static func pairs(_ runs: [NSRange], in source: NSString) -> [(NSRange, NSRange)] {
        var next = [Int: NSRange]()
        var result = [(NSRange, NSRange)]()
        for run in runs.reversed() {
            let open = opening(run, in: source)
            if let close = next[open.length] { result.append((open, close)) }
            next[run.length] = run
        }
        return result
    }

    private static func opening(_ run: NSRange, in source: NSString) -> NSRange {
        guard escaped(run, in: source) else { return run }
        return NSRange(location: run.location + 1, length: run.length - 1)
    }

    private static func escaped(_ run: NSRange, in source: NSString) -> Bool {
        var index = run.location
        while index > 0, source.character(at: index - 1) == 92 { index -= 1 }
        return !(run.location - index).isMultiple(of: 2)
    }

    private static func unpadded(_ range: NSRange, in source: NSString) -> NSRange {
        guard range.length > 2, source.character(at: range.location) == 32,
              source.character(at: NSMaxRange(range) - 1) == 32 else { return range }
        if source.substring(with: range).allSatisfy({ $0 == " " }) { return range }
        return NSRange(location: range.location + 1, length: range.length - 2)
    }

    static func unfinished(_ prefix: String) -> Bool {
        guard prefix.contains("`") else { return false }
        let source = prefix as NSString
        let range = NSRange(location: 0, length: source.length)
        var width = 0
        for match in backticks?.matches(in: prefix, range: range) ?? [] {
            if width == 0 {
                width = opening(match.range, in: source).length
            } else if width == match.range.length {
                width = 0
            }
        }
        return width != 0
    }

    static func toggle(_ selection: MarkdownSelection) -> MarkdownEdit {
        let text = selection.content.base
        let range = selection.range
        let line = (text as NSString).lineRange(for: range)
        for token in tokens(in: text, line: line) {
            if token.content == range {
                let whole = NSRange(location: 0, length: range.length)
                return MarkdownEdit(token.range, String(selection.content), selecting: whole)
            }
            if let edit = inside(token, selection: selection) { return edit }
        }
        if range.length == 0 { return emptyEdit(selection) }
        let edit = wrap(selection)
        let proposed = edit.applying(to: text)
        let updated = (proposed as NSString).lineRange(for: edit.selection)
        let spans = tokens(in: proposed, line: updated)
        return spans.contains { $0.content == edit.selection } ? edit : unchanged(selection)
    }

    private static func inside(_ token: MarkdownToken, selection: MarkdownSelection) -> MarkdownEdit? {
        let range = selection.range
        let outer = token.range
        if range.length > 0 {
            let overlap = NSIntersectionRange(outer, range).length
            return overlap > 0 && overlap < outer.length ? unchanged(selection) : nil
        }
        guard range.location > outer.location, range.location < NSMaxRange(outer) else { return nil }
        if let exit = edge(range.location, in: token) {
            return MarkdownEdit(NSRange(location: exit, length: 0), "")
        }
        return unchanged(selection)
    }

    private static func unchanged(_ selection: MarkdownSelection) -> MarkdownEdit {
        let local = NSRange(location: 0, length: selection.range.length)
        return MarkdownEdit(selection.range, String(selection.content), selecting: local)
    }

    private static func emptyEdit(_ selection: MarkdownSelection) -> MarkdownEdit {
        let left = selection.before
        let right = selection.after
        let index = selection.range.location
        let source = selection.content.base as NSString
        if left.hasSuffix("`"), right.hasPrefix("`") {
            let pair = NSRange(location: index - 1, length: 2)
            guard !left.hasSuffix("``"), !right.hasPrefix("``"), !escaped(pair, in: source) else {
                return unchanged(selection)
            }
            return MarkdownEdit(pair, "")
        }
        guard !left.hasSuffix("`"), !right.hasPrefix("`"), !escaped(selection.range, in: source) else {
            return unchanged(selection)
        }
        let edit = wrap(selection)
        let proposed = edit.applying(to: selection.content.base)
        let line = (proposed as NSString).lineRange(for: edit.selection)
        let spans = tokens(in: proposed, line: line)
        let matched = spans.contains { NSLocationInRange(edit.selection.location, $0.range) }
        return matched ? unchanged(selection) : edit
    }

    private static func edge(_ index: Int, in token: MarkdownToken) -> Int? {
        if index == token.content.location { return token.range.location }
        if index == NSMaxRange(token.content) { return NSMaxRange(token.range) }
        return nil
    }

    private static func wrap(_ selection: MarkdownSelection) -> MarkdownEdit {
        let literal = String(selection.content)
        let range = NSRange(location: 0, length: literal.utf16.count)
        let longest = backticks?.matches(in: literal, range: range).map(\.range.length).max() ?? 0
        let marker = String(repeating: "`", count: longest + 1)
        let space = needsPadding(literal) ? " " : ""
        let inner = NSRange(location: marker.utf16.count + space.utf16.count, length: range.length)
        return MarkdownEdit(selection.range, marker + space + literal + space + marker, selecting: inner)
    }

    private static func needsPadding(_ text: String) -> Bool {
        if text.first == "`" || text.last == "`" { return true }
        return text.first == " " && text.last == " " && !text.allSatisfy { $0 == " " }
    }
}
