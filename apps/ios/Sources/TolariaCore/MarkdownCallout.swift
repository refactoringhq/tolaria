import Foundation

/// A callout is a quote with a recognized opening marker. Leave folded and
/// third-party markers visible so editing never silently changes their meaning.
struct MarkdownCallout: Equatable {
    enum Tone: String, CaseIterable {
        case tip, note, important, warning, caution
    }

    let tone: Tone
    let range: NSRange
    private let original: String

    init?(_ text: String, at start: Int) {
        guard text.hasPrefix("[!"), let end = text.prefix(14).firstIndex(of: "]") else { return nil }
        let suffix = text[text.index(after: end)...]
        guard suffix.isEmpty || suffix.first?.isWhitespace == true,
              let tone = Tone(rawValue: text[..<end].dropFirst(2).lowercased()) else { return nil }
        self.tone = tone
        original = String(text[...end])
        range = NSRange(location: start, length: original.utf16.count)
    }

    static func at(_ caret: Int, in text: String, tokens: [MarkdownToken]) -> Self? {
        let source = text as NSString
        guard (0...source.length).contains(caret) else { return nil }
        let line = source.lineRange(for: NSRange(location: caret, length: 0))
        // Selection updates are frequent. Skip the token scan outside possible callouts.
        guard line.length >= 7, source.range(of: "[!", options: .literal, range: line).location != NSNotFound else {
            return nil
        }
        guard let quote = tokens.first(where: { $0.kind == .quote && NSLocationInRange($0.range.location, line) })
        else { return nil }
        return Self(quote: quote.range, source: source)
    }

    init?(quote: NSRange, source: NSString) {
        guard quote.length == 1, NSMaxRange(quote) <= source.length, source.substring(with: quote) == ">" else {
            return nil
        }
        var end = 0
        source.getLineStart(nil, end: nil, contentsEnd: &end, for: quote)
        var start = NSMaxRange(quote)
        while start < end, [9, 32].contains(source.character(at: start)) { start += 1 }
        guard start < end, source.character(at: start) == 91 else { return nil }
        self.init(source.substring(with: NSRange(location: start, length: end - start)), at: start)
    }

    func changing(to choice: Tone, in text: String) -> MarkdownEdit? {
        guard choice != tone, let target = Range(range, in: text), text[target] == original else { return nil }
        return MarkdownEdit(range, "[!" + choice.rawValue.uppercased() + "]")
    }
}
