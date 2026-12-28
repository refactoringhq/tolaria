import Foundation

/// Reuse tokens only if exactly one physical line can have changed. The
/// editor owns this snapshot. Reading, search and file operations are stateless.
struct EditorSyntax {
    enum Mode { case styled, source }
    private var previous = ""
    private var reusableMode: Mode?
    private(set) var tokens: [MarkdownToken] = []

    mutating func update(_ text: String, mode: Mode, caret: Int? = nil) -> NSRange? {
        defer { previous = text }
        if let caret, reusableMode == mode,
           let change = LineChange(previous: previous, text: text, caret: caret),
           replace(change, mode: mode) {
            return change.after.range
        }
        // Display equations depend on the block parser, including HTML and
        // earlier fences. Reparse those documents as a whole.
        reusableMode = mode == .styled && (text as NSString).contains("$$") ? nil : mode
        tokens = MarkdownSyntax.tokens(in: text, editor: mode == .styled)
        return nil
    }

    private mutating func replace(_ change: LineChange, mode: Mode) -> Bool {
        let first = tokens.firstIndex { $0.range.location >= change.before.range.location } ?? tokens.count
        let rest = tokens[first...].firstIndex { $0.range.location >= NSMaxRange(change.before.range) } ?? tokens.count
        let body = String(change.after.content)
        guard !tokens[first..<rest].contains(where: { $0.kind == .fence }),
              mode == .source || !(body as NSString).contains("$$") else { return false }
        let parsed = MarkdownSyntax.tokens(in: body, editor: mode == .styled)
        guard !parsed.contains(where: { $0.kind == .fence }) else { return false }
        if change.delta != 0 {
            for index in rest..<tokens.count { tokens[index] = tokens[index].shifted(by: change.delta) }
        }
        tokens.replaceSubrange(first..<rest, with: parsed.map { $0.shifted(by: change.after.range.location) })
        return true
    }

    private struct LineChange {
        let before: MarkdownSelection
        let after: MarkdownSelection
        var delta: Int { after.range.length - before.range.length }

        init?(previous: String, text: String, caret: Int) {
            guard let next = Self.line(in: text, at: caret),
                  let old = Self.line(in: previous, at: next.range.location),
                  old.before.utf8.elementsEqual(next.before.utf8),
                  old.after.utf8.elementsEqual(next.after.utf8),
                  Self.ending(old.content) == Self.ending(next.content) else { return nil }
            before = old
            after = next
        }

        private static func line(in text: String, at caret: Int) -> MarkdownSelection? {
            guard (0...text.utf16.count).contains(caret) else { return nil }
            let range = (text as NSString).lineRange(for: NSRange(location: caret, length: 0))
            return MarkdownSelection(range, in: text)
        }

        private static func ending(_ line: Substring) -> Character? {
            guard let end = line.last, end.isNewline else { return nil }
            return end
        }
    }
}

/// The syntax snapshot already verified the bytes outside the edited line.
/// A preview must also occupy the same range in that prefix or suffix, even
/// when a changed delimiter elsewhere alters how a table is parsed.
struct EditorPreviewLayout {
    let length: Int
    var blocks: [NSRange] = []
    var pictures: [NSRange] = []
    var editing = IndexSet()

    func canReuse(_ old: Self, outside area: NSRange) -> Bool {
        func match(_ current: [NSRange], _ previous: [NSRange]) -> Bool {
            guard current.count == previous.count else { return false }
            return zip(current, previous).allSatisfy { next, before in
                if NSMaxRange(next) <= area.location { return next == before }
                return next.location >= NSMaxRange(area) && next.length == before.length &&
                    length - next.location == old.length - before.location
            }
        }
        return editing == old.editing && match(blocks, old.blocks) && match(pictures, old.pictures)
    }
}

private extension MarkdownToken {
    func shifted(by delta: Int) -> MarkdownToken {
        func shifted(_ span: NSRange) -> NSRange {
            NSRange(location: span.location + delta, length: span.length)
        }
        return MarkdownToken(kind: kind, range: shifted(range), content: shifted(content), target: target)
    }
}
