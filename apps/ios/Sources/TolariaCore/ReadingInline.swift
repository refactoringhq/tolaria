import Foundation

struct ReadingEquation: Identifiable, Equatable {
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
    enum Style { case plain, bold, italic, code, strike, highlight, link, image, math }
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
    typealias Match = (range: NSRange, item: ReadingInline)
    private static let image = try? NSRegularExpression(
        pattern: #"(?<!\\)(?:\[)?!\[([^\]\r\n]*)\]\(((?:[^()\r\n]|\([^()\r\n]*\))+)\)(?:\]\(([^)\r\n]+)\))?"#
    )
    private static let wiki = try? NSRegularExpression(pattern: #"(?<!\\)!\[\[([^\]\r\n|]+)(?:\|([^\]\r\n]+))?\]\]"#)
    private static let math = try? NSRegularExpression(
        pattern: #"(?<![\\$])(\${1,2})(?![\s$])((?:\\[^\r\n]|[^\\$\r\n])+?)(?<!\s)\1(?!\$)"#
    )

    func read(_ tokens: [MarkdownToken]) -> [ReadingInline] {
        var items = tokens.compactMap(inline)
        items += matches(Self.image, make: picture)
        items += matches(Self.wiki, make: wikiImage)
        items += matches(Self.math, make: formula)
        items.sort {
            if $0.range.location == $1.range.location { return $0.range.length > $1.range.length }
            return $0.range.location < $1.range.location
        }
        var result = [ReadingInline]()
        var cursor = 0
        for match in items where match.range.location >= cursor {
            if cursor < match.range.location { result.append(plain(cursor, match.range.location)) }
            result.append(match.item)
            cursor = NSMaxRange(match.range)
        }
        if cursor < text.length { result.append(plain(cursor, text.length)) }
        return result
    }

    private func plain(_ start: Int, _ end: Int) -> ReadingInline {
        let content = text.substring(with: NSRange(location: start, length: end - start))
        return ReadingInline(label: content, style: .plain)
    }

    private func inline(_ token: MarkdownToken) -> Match? {
        guard let style = style(for: token.kind) else { return nil }
        let target = token.target.map(ReadingImage.destination)
        let item = ReadingInline(label: text.substring(with: token.content), style: style,
                                 destination: target, wiki: token.isWikilink(in: text))
        return (token.range, item)
    }

    private func style(for kind: MarkdownToken.Kind) -> ReadingInline.Style? {
        switch kind {
        case .link: .link
        case .bold: .bold
        case .italic: .italic
        case .code: .code
        case .strike: .strike
        case .highlight: .highlight
        default: nil
        }
    }

    private func matches(
        _ regex: NSRegularExpression?, make: (NSTextCheckingResult) -> ReadingInline
    ) -> [Match] {
        let range = NSRange(location: 0, length: text.length)
        let results = regex?.matches(in: text as String, range: range) ?? []
        return results.map { ($0.range, make($0)) }
    }

    private func picture(_ match: NSTextCheckingResult) -> ReadingInline {
        let alt = text.substring(with: match.range(at: 1))
        let destination = text.substring(with: match.range(at: 2))
        let outer = match.range(at: 3)
        let link = outer.location == NSNotFound ? nil : ReadingImage.destination(text.substring(with: outer))
        return ReadingInline(label: alt, style: .image, image: ReadingImage(alt: alt, target: destination, link: link))
    }

    private func wikiImage(_ match: NSTextCheckingResult) -> ReadingInline {
        let path = text.substring(with: match.range(at: 1))
        let alias = match.range(at: 2)
        let alt = alias.location == NSNotFound ? path : text.substring(with: alias)
        return ReadingInline(label: alt, style: .image, image: ReadingImage(alt: alt, target: path, link: nil))
    }

    private func formula(_ match: NSTextCheckingResult) -> ReadingInline {
        let interior = match.range(at: 2)
        let range = NSRange(location: interior.location + offset, length: interior.length)
        let equation = ReadingEquation(source: text.substring(with: interior), range: range,
                                       display: match.range(at: 1).length == 2)
        return ReadingInline(label: text.substring(with: match.range), style: .math, equation: equation)
    }
}
