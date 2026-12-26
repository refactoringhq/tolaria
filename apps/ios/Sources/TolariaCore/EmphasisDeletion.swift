import Foundation

extension MarkdownToken {
    /// Removing the text between two identically styled runs can join their
    /// contents directly. A child marker is narrower than its combined style.
    static func joined(
        _ wrappers: [Self], span: NSRange, inserted: String, retained: String
    ) -> MarkdownEdit? {
        guard let next = wrappers.first(where: { $0.range.location == NSMaxRange(span) && !$0.emphasis.isEmpty }),
              let prior = wrappers.last(where: { $0.matchesEdge(of: next, across: span) }) else { return nil }
        if span.location == NSMaxRange(prior.range), inserted.isEmpty, retained.isEmpty {
            return MarkdownEdit(NSRange(NSMaxRange(prior.content)..<next.content.location), "")
        }
        let width = prior.content.location - prior.range.location
        guard prior.content.location <= span.location, span.location <= NSMaxRange(prior.content),
              retained == String(repeating: "*", count: width) else { return nil }
        return MarkdownEdit(NSRange(span.location..<next.content.location), inserted)
    }

    private func matchesEdge(of next: Self, across span: NSRange) -> Bool {
        guard kind == next.kind, content.location - range.location == next.content.location - next.range.location else {
            return false
        }
        return NSMaxRange(range) >= span.location && NSMaxRange(range) <= next.range.location
    }

    /// Removing the first or last word may expose whitespace
    /// inside the surviving pair. Shift the delimiter over that whitespace.
    func shiftingEdge(afterRemoving span: NSRange, in text: NSString) -> MarkdownEdit? {
        guard !emphasis.isEmpty, NSIntersectionRange(content, span) == span else { return nil }
        if span.location == content.location {
            let tail = NSRange(NSMaxRange(span)..<NSMaxRange(content))
            return shiftedWhitespace(tail, prefix: true, in: text)
        }
        if NSMaxRange(span) == NSMaxRange(content) {
            let head = NSRange(content.location..<span.location)
            return shiftedWhitespace(head, prefix: false, in: text)
        }
        return nil
    }

    private func shiftedWhitespace(_ part: NSRange, prefix: Bool, in text: NSString) -> MarkdownEdit? {
        let options: NSString.CompareOptions = prefix ? [] : .backwards
        let word = text.rangeOfCharacter(from: CharacterSet.whitespaces.inverted, options: options, range: part)
        if word.location == NSNotFound { return MarkdownEdit(range, text.substring(with: part)) }
        let start = prefix ? part.location : NSMaxRange(word)
        let end = prefix ? word.location : NSMaxRange(part)
        guard start < end else { return nil }
        let whitespace = text.substring(with: NSRange(start..<end))
        let marker = text.substring(with: NSRange(range.location..<content.location))
        if prefix { return MarkdownEdit(NSRange(range.location..<end), whitespace + marker) }
        return MarkdownEdit(NSRange(start..<NSMaxRange(range)), marker + whitespace)
    }
}
