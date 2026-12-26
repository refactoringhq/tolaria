import Foundation

struct ReadingEquation: Identifiable, Equatable {
    static let pattern = try? NSRegularExpression(
        pattern: #"(?<![\\$])(\${1,2})(?![\s$])((?:\\[^\r\n]|[^\\$\r\n])+?)(?<!\s)\1(?!\$)"#
    )

    let source: String
    let range: NSRange
    let display: Bool
    var id: Int { range.location }

    func accepts(_ value: String) -> Bool {
        let marker = display ? "$$" : "$"
        let parsed = ReadingInline.parse(marker + value + marker)
        return parsed.count == 1 && parsed.first?.equation?.source == value
    }
}

struct ReadingInline: Equatable {
    enum Style { case plain, bold, italic, boldItalic, code, strike, highlight, link, image, math }
    let label: String
    let style: Style
    var destination: String?
    var equation: ReadingEquation?
    var image: ReadingImage?
    var wiki = false
    var navigationTarget: String? { destination?.navigationTarget(wiki: wiki) }

    static func parse(_ text: String, offset: Int = 0) -> [Self] {
        let scanner = ReadingScanner(text: text as NSString, offset: offset)
        return scanner.read(MarkdownSyntax.tokens(in: text))
    }
}

private struct ReadingScanner {
    let text: NSString
    let offset: Int
    typealias Match = (range: NSRange, pieces: [ReadingInline])

    func read(_ tokens: [MarkdownToken]) -> [ReadingInline] {
        var items = tokens.compactMap(inline)
        items += pictures(MarkdownPictures(in: text as String, syntax: tokens))
        items += matches(ReadingEquation.pattern, make: formula)
        items.sort {
            if $0.range.location == $1.range.location { return $0.range.length > $1.range.length }
            return $0.range.location < $1.range.location
        }
        var result = [ReadingInline]()
        var cursor = 0
        for match in items where match.range.location >= cursor {
            if cursor < match.range.location { result.append(plain(cursor, match.range.location)) }
            result.append(contentsOf: match.pieces)
            cursor = NSMaxRange(match.range)
        }
        if cursor < text.length { result.append(plain(cursor, text.length)) }
        return result
    }

    private func pictures(_ source: MarkdownPictures) -> [Match] {
        var remaining = source.items[...]
        var result: [Match] = []
        for link in source.mixed {
            while let first = remaining.first, first.range.location < link.label.lowerBound {
                result.append((first.range, [image(first.image)]))
                remaining.removeFirst()
            }
            guard let first = remaining.first, NSMaxRange(first.range) <= link.label.upperBound else { continue }
            let target = NSRange(location: link.label.upperBound + 2, length: link.end - link.label.upperBound - 2)
            let url = ReadingImage.destination(text.substring(with: target))
            var pieces = [ReadingInline]()
            var cursor = link.label.lowerBound
            for picture in remaining.prefix(while: { NSMaxRange($0.range) <= link.label.upperBound }) {
                appendCaption(cursor..<picture.range.location, url, to: &pieces)
                let linked = ReadingImage(alt: picture.image.alt, target: picture.image.target, link: url)
                pieces.append(image(linked))
                cursor = NSMaxRange(picture.range)
                remaining.removeFirst()
            }
            appendCaption(cursor..<link.label.upperBound, url, to: &pieces)
            result.append((NSRange((link.label.lowerBound - 1)...link.end), pieces))
        }
        return result + remaining.map { ($0.range, [image($0.image)]) }
    }

    private func image(_ picture: ReadingImage) -> ReadingInline {
        ReadingInline(label: picture.alt, style: .image, image: picture)
    }

    private func appendCaption(_ span: Range<Int>, _ url: String, to result: inout [ReadingInline]) {
        guard !span.isEmpty else { return }
        result.append(ReadingInline(label: text.substring(with: NSRange(span)), style: .link, destination: url))
    }

    private func plain(_ start: Int, _ end: Int) -> ReadingInline {
        let content = text.substring(with: NSRange(location: start, length: end - start))
        return ReadingInline(label: content, style: .plain)
    }

    private func inline(_ token: MarkdownToken) -> Match? {
        guard let style = style(for: token.kind) else { return nil }
        if !token.nested.isEmpty { return nested(token, style: style) }
        let target = token.target.map(ReadingImage.destination)
        let item = ReadingInline(label: text.substring(with: token.content), style: style,
                                 destination: target, wiki: token.isWikilink(in: text))
        return (token.range, [item])
    }

    private func nested(_ token: MarkdownToken, style: ReadingInline.Style) -> Match {
        var pieces: [ReadingInline] = []
        func append(_ start: Int, _ end: Int, _ trait: ReadingInline.Style) {
            guard start < end else { return }
            let label = text.substring(with: NSRange(start..<end))
            pieces.append(ReadingInline(label: label, style: trait))
        }
        let width = token.kind == .bold ? 1 : 2
        var position = token.content.location
        for inner in token.nested {
            append(position, inner.location, style)
            append(inner.location + width, NSMaxRange(inner) - width, .boldItalic)
            position = NSMaxRange(inner)
        }
        append(position, NSMaxRange(token.content), style)
        return (token.range, pieces)
    }

    private func style(for kind: MarkdownToken.Kind) -> ReadingInline.Style? {
        switch kind {
        case .link: .link
        case .code: .code
        case .strike: .strike
        case .highlight: .highlight
        default: emphasis(for: kind)
        }
    }

    private func emphasis(for kind: MarkdownToken.Kind) -> ReadingInline.Style? {
        switch kind {
        case .bold: .bold
        case .italic: .italic
        case .boldItalic: .boldItalic
        default: nil
        }
    }

    private func matches(
        _ regex: NSRegularExpression?, make: (NSTextCheckingResult) -> ReadingInline
    ) -> [Match] {
        let range = NSRange(location: 0, length: text.length)
        let results = regex?.matches(in: text as String, range: range) ?? []
        return results.map { ($0.range, [make($0)]) }
    }

    private func formula(_ match: NSTextCheckingResult) -> ReadingInline {
        let interior = match.range(at: 2)
        let range = NSRange(location: interior.location + offset, length: interior.length)
        let equation = ReadingEquation(source: text.substring(with: interior), range: range,
                                       display: match.range(at: 1).length == 2)
        return ReadingInline(label: text.substring(with: match.range), style: .math, equation: equation)
    }
}
