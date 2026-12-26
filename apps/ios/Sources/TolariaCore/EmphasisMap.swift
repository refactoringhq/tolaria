import Foundation

/// Delimiters can only be removed when the whole parsed run participates
/// in the edit. Treat links, code, structural prefixes and objects as opaque.
struct EmphasisMap {
    let span: NSRange
    private(set) var punctuation = IndexSet()
    private var protected = IndexSet()
    private var bold = IndexSet()
    private var italic = IndexSet()

    init(_ text: String, tokens: [MarkdownToken], range: NSRange) {
        span = Self.expanded(range, tokens: tokens)
        let source = text as NSString
        protectObjects(text, tokens: tokens)
        for token in tokens where NSIntersectionRange(token.range, span).length > 0 {
            if token.emphasis.isEmpty {
                protect(token, in: source)
            } else if !protected.intersects(integersIn: token.range.location..<NSMaxRange(token.range)) {
                record(token)
            }
        }
    }

    private mutating func protectObjects(_ text: String, tokens: [MarkdownToken]) {
        let pictures = MarkdownPictures(in: text, syntax: tokens)
        for item in pictures.items { protect(item.range) }
        for link in pictures.mixed { protected.insert(integersIn: (link.label.lowerBound - 1)...link.end) }
        if text.contains("$") {
            let range = NSRange(location: 0, length: text.utf16.count)
            for match in ReadingEquation.pattern?.matches(in: text, range: range) ?? [] { protect(match.range) }
        }
        protectBlocks(text)
    }

    private mutating func protectBlocks(_ text: String) {
        guard text.contains("|") || text.contains("$$") else { return }
        let blocks = MarkdownBlocks(text)
        for table in blocks.tables { protect(table.range) }
        for block in blocks.sources { protect(block.range) }
    }

    private mutating func protect(_ range: NSRange) {
        protected.insert(integersIn: range.location..<NSMaxRange(range))
    }

    private static func expanded(_ selection: NSRange, tokens: [MarkdownToken]) -> NSRange {
        var result = selection
        let marks = tokens.filter { !$0.emphasis.isEmpty }.sorted { $0.range.location < $1.range.location }
        for token in marks.reversed() where NSMaxRange(token.range) >= result.location {
            if token.range.location <= NSMaxRange(result) { result = NSUnionRange(result, token.range) }
        }
        for token in marks where token.range.location == NSMaxRange(result) {
            result = NSUnionRange(result, token.range)
        }
        return result
    }

    private mutating func record(_ token: MarkdownToken) {
        let range = token.content.location..<NSMaxRange(token.content)
        if token.emphasis.contains(.bold) { bold.insert(integersIn: range) }
        if token.emphasis.contains(.italic) { italic.insert(integersIn: range) }
        punctuation.insert(integersIn: token.range.location..<range.lowerBound)
        punctuation.insert(integersIn: range.upperBound..<NSMaxRange(token.range))
    }

    private mutating func protect(_ token: MarkdownToken, in source: NSString) {
        if case .heading = token.kind {
            protected.insert(integersIn: token.range.location..<token.content.location)
            return
        }
        let range = token.paragraphPrefix(in: source) ?? token.range
        protected.insert(integersIn: range.location..<NSMaxRange(range))
        if token.kind == .link, range.location > 0, source.character(at: range.location - 1) == 33 {
            protected.insert(range.location - 1)
        }
    }

    func canStyle(_ value: Character, at index: Int) -> Bool {
        !value.isWhitespace && value.utf16.first != 42 && value != "\\" && !protected.contains(index)
    }

    func style(at index: Int) -> Emphasis {
        var result: Emphasis = []
        if bold.contains(index) { result.insert(.bold) }
        if italic.contains(index) { result.insert(.italic) }
        return result
    }
}
