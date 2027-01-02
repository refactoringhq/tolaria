import Foundation

/// The reader and rich Find use the same UTF-16 ranges for a picture and its optional link.
struct MarkdownPictures {
    struct Picture {
        let range: NSRange
        let image: ReadingImage
    }

    struct Link {
        let label: Range<Int>
        let end: Int
    }

    private(set) var mixed: [Link] = []
    private(set) var items: [Picture] = []
    private var protected = IndexSet()

    init(in text: String, syntax: [MarkdownToken]) {
        guard text.contains("![") else { return }
        let source = text as NSString
        let index = PictureDelimiters(source, syntax: syntax)
        var cursor = 0
        for start in index.openers where start >= cursor {
            guard let item = index.picture(at: start, in: source) else { continue }
            items.append(item)
            cursor = NSMaxRange(item.range)
            protected.insert(integersIn: item.range.location..<cursor)
        }
        includeMixedLabels(index.links)
    }

    private mutating func includeMixedLabels(_ links: [Link]) {
        // Only the prose in a mixed label such as [Map ![](map.jpg)](url)
        // is searchable. The destination belongs to the enclosing link.
        for link in links where protected.intersects(integersIn: link.label) {
            guard !protected.contains(link.label.lowerBound - 1) else { continue }
            mixed.append(link)
            protected.insert(link.label.lowerBound - 1)
            protected.insert(integersIn: link.label.upperBound...link.end)
        }
        mixed.sort { $0.label.lowerBound < $1.label.lowerBound }
    }

    /// Keep offsets stable until Find removes its punctuation gaps. Each image
    /// separates search regions, so even a regular expression cannot cross it.
    func mask(in surface: NSMutableString) {
        for span in protected.rangeView {
            surface.replaceCharacters(in: NSRange(span), with: String(repeating: "\n", count: span.count))
        }
    }
}

/// Pair delimiters once. A failed parse must not scan the remaining document
/// again for every incomplete opener or consume the next valid image.
struct PictureDelimiters {
    typealias Link = MarkdownPictures.Link

    private var square = Pairs()
    private var round = Pairs()
    private(set) var openers: [Int] = []

    var links: [Link] {
        square.ends.compactMap { start, stop in
            guard let end = round.ends[stop + 1] else { return nil }
            return Link(label: (start + 1)..<stop, end: end)
        }
    }

    // Each active link owns its bracket depth. A bracket in a filename
    // must not close the enclosing label. Nested valid links still parse
    // even if an earlier destination on the same line is unfinished.
    private var destinations: [(start: Int, depth: Int)] = []
    private var lastLabelEnd: Int?

    init(_ text: NSString, syntax: [MarkdownToken]) {
        let literals = PictureLiterals(in: text, syntax: syntax)
        var cursor = 0
        while cursor < text.length {
            let code = text.character(at: cursor)
            if code == 10 || code == 13 {
                square.stack.removeAll(keepingCapacity: true)
                round.stack.removeAll(keepingCapacity: true)
                destinations.removeAll(keepingCapacity: true)
            }
            defer { cursor += 1 }
            if literals.code.contains(cursor) { continue }
            if let stop = literals.end(at: cursor, in: text, destination: inDestination) {
                cursor = stop
                continue
            }
            record(code, in: text, at: cursor)
        }
    }

    private var inDestination: Bool {
        guard let start = round.stack.last else { return false }
        return destinations.last?.start == start
    }

    private mutating func record(_ code: unichar, in text: NSString, at position: Int) {
        switch code {
        case 33 where position + 1 < text.length && text.character(at: position + 1) == 91:
            openers.append(position)
        case 91: square.stack.append(position)
        case 93 where square.stack.count > (destinations.last?.depth ?? 0):
            lastLabelEnd = position
            square.close(at: position)
        case 40:
            if lastLabelEnd == position - 1 { destinations.append((position, square.stack.count)) }
            round.stack.append(position)
        case 41: closeRound(at: position)
        default: break
        }
    }

    private mutating func closeRound(at position: Int) {
        if inDestination, let destination = destinations.popLast() {
            square.stack.removeLast(square.stack.count - destination.depth)
        }
        round.close(at: position)
    }

    /// Inline code or an image can own the visible token inside a link.
    /// Include its hidden destination even when the caret is in raw source.
    func linkEnd(for selection: NSRange) -> Int? {
        let index = NSMaxRange(selection) - 1
        let labels = links.filter { $0.label.lowerBound - 1 <= index && index <= $0.end }
        let images = openers.compactMap { start -> Int? in
            guard start <= index, let stop = square.ends[start + 1] else { return nil }
            let end = square.ends[start + 2] == stop - 1 ? stop : round.ends[stop + 1]
            return end.flatMap { index <= $0 ? $0 + 1 : nil }
        }
        return (labels.map { $0.end + 1 } + images).max()
    }

    func picture(at start: Int, in text: NSString) -> MarkdownPictures.Picture? {
        guard let stop = square.ends[start + 1] else { return nil }
        if square.ends[start + 2] == stop - 1 {
            let raw = text.substring(with: NSRange(location: start + 3, length: stop - start - 4))
            let parts = raw.split(separator: "|", maxSplits: 1, omittingEmptySubsequences: false)
            guard let path = parts.first, !path.isEmpty else { return nil }
            let image = ReadingImage(alt: String(parts.last ?? path), target: wikiTarget(String(path)), link: nil)
            return embed(image, span: start...stop, in: text)
        }
        guard let end = round.ends[stop + 1], end > stop + 2 else { return nil }
        let raw = text.substring(with: NSRange(location: start + 2, length: stop - start - 2))
        let target = text.substring(with: NSRange(location: stop + 2, length: end - stop - 2))
        let image = ReadingImage(alt: MarkdownLinkLabel(raw: raw).decoded, target: target, link: nil)
        return embed(image, span: start...end, in: text)
    }

    private func wikiTarget(_ path: String) -> String {
        // Only local targets need the wiki spelling for vault-root precedence.
        if path.contains(":"), RemotePicture(ReadingImage.destination(path)) != nil { return path }
        return "[[" + path + "]]"
    }

    private func embed(_ picture: ReadingImage, span: ClosedRange<Int>, in text: NSString)
        -> MarkdownPictures.Picture {
        let start = span.lowerBound - 1
        let close = span.upperBound + 1
        guard square.ends[start] == close, let end = round.ends[close + 1] else {
            return .init(range: NSRange(span), image: picture)
        }
        let raw = text.substring(with: NSRange(location: close + 2, length: end - close - 2))
        let image = ReadingImage(alt: picture.alt, target: picture.target, link: ReadingImage.destination(raw))
        return .init(range: NSRange(start...end), image: image)
    }

    private struct Pairs {
        var stack: [Int] = []
        var ends: [Int: Int] = [:]

        mutating func close(at position: Int) {
            if let opening = stack.popLast() { ends[opening] = position }
        }
    }
}

private struct PictureLiterals {
    var code = IndexSet()
    var ends: [Int: Int] = [:]
    private static let angle = try? NSRegularExpression(pattern: #"\]\([ \t]*(<[^<>\r\n]*>)"#)
    private static let title = try? NSRegularExpression(
        pattern: #"[ \t]("([^"\\\r\n]|\\[^\r\n])*"|'([^'\\\r\n]|\\[^\r\n])*')[ \t]*(?=\))"#
    )

    init(in text: NSString, syntax: [MarkdownToken]) {
        for token in syntax where token.kind == .code || token.kind == .fence {
            code.insert(integersIn: token.range.location..<NSMaxRange(token.range))
        }
        let full = NSRange(location: 0, length: text.length)
        for pattern in [Self.angle, Self.title] {
            for match in pattern?.matches(in: text as String, range: full) ?? [] {
                let span = match.range(at: 1)
                ends[span.location] = NSMaxRange(span) - 1
            }
        }
    }

    func end(at position: Int, in text: NSString, destination: Bool) -> Int? {
        guard text.character(at: position) == 92 else { return destination ? ends[position] : nil }
        guard position + 1 < text.length else { return position }
        let next = text.character(at: position + 1)
        return next == 10 || next == 13 ? position : position + 1
    }
}
