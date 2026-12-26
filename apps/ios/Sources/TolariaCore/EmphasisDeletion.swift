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
        let marker = prior.emphasis.markers.joined().prefix(width)
        guard prior.content.location <= span.location, span.location <= NSMaxRange(prior.content),
              retained == marker else { return nil }
        return MarkdownEdit(NSRange(span.location..<next.content.location), inserted)
    }

    private func matchesEdge(of next: Self, across span: NSRange) -> Bool {
        guard kind == next.kind, content.location - range.location == next.content.location - next.range.location else {
            return false
        }
        return NSMaxRange(range) >= span.location && NSMaxRange(range) <= next.range.location
    }
}
