import Foundation

struct NoteOutline {
    struct Item: Identifiable, Equatable {
        let id: Int
        let title: String
        let level: Int
    }

    private let snapshot: String
    private let rootOffset: Int
    let items: [Item]

    init(_ text: String, title: String? = nil, raw: Bool = false) {
        snapshot = text
        let body = raw ? MarkdownDocument(text).body : text
        let offset = text.utf16.count - body.utf16.count
        let headings = Self.sections(body, offset: offset)
        guard let title, !title.isEmpty else {
            rootOffset = offset
            items = headings
            return
        }
        let duplicate = headings.first?.level == 1 && NotePreview(body).heading == title
        rootOffset = duplicate ? headings.first?.id ?? offset : offset
        let root = Item(id: -1, title: title, level: 1)
        items = [root] + headings.dropFirst(duplicate ? 1 : 0)
    }

    private static func sections(_ body: String, offset: Int) -> [Item] {
        let source = body as NSString
        return MarkdownSyntax.tokens(in: body).compactMap { token in
            guard case .heading(let level) = token.kind else { return nil }
            let title = source.substring(with: token.content).trimmingCharacters(in: .whitespaces)
            return Item(id: offset + token.range.location, title: title, level: level)
        }
    }

    func location(of item: Item, in text: String) -> Int? {
        guard snapshot.utf8.elementsEqual(text.utf8), items.contains(item) else { return nil }
        return item.id < 0 ? rootOffset : item.id
    }
}

struct NoteTextSearch {
    enum Problem {
        case invalid, emptyMatch
    }

    private let projection: SearchProjection
    private var expression: NSRegularExpression?
    private var matches: [NSTextCheckingResult] = []
    private(set) var ranges: [NSRange] = []
    private(set) var problem: Problem?

    init(_ text: String, query: String, regex: Bool = false, matchCase: Bool = false, rich: Bool = false) {
        projection = SearchProjection(text, rich: rich && !query.isEmpty)
        guard !query.isEmpty else { return }
        let search = Pattern(query: query, regex: regex, matchCase: matchCase)
        guard let pattern = search.compile() else {
            problem = .invalid
            return
        }
        let result = SearchResults(pattern, in: projection)
        if let failure = result.problem {
            problem = failure
            return
        }
        expression = regex ? pattern : nil
        matches = result.matches
        ranges = matches.map { projection.sourceRange($0.range) }
    }

    private struct Pattern {
        let query: String
        let regex: Bool
        let matchCase: Bool

        func compile() -> NSRegularExpression? {
            guard !regex || permitsRegularExpression else { return nil }
            let source = regex ? query : NSRegularExpression.escapedPattern(for: query)
            return try? NSRegularExpression(pattern: source, options: matchCase ? [] : [.caseInsensitive])
        }

        private var permitsRegularExpression: Bool {
            let nested = #"\([^)]*[+*{|][^)]*\)[+*{]"#
            return query.utf16.count <= 512 && query.range(of: nested, options: .regularExpression) == nil
        }
    }

    private final class SearchResults {
        private let deadline = ProcessInfo.processInfo.systemUptime + 0.075
        private(set) var matches: [NSTextCheckingResult] = []
        private(set) var problem: Problem?

        init(_ pattern: NSRegularExpression, in projection: SearchProjection) {
            projection.visitRegions { region in
                if expired { problem = .invalid; return false }
                pattern.enumerateMatches(in: projection.text, options: .reportProgress, range: region, using: record)
                return problem == nil
            }
        }

        private var expired: Bool {
            ProcessInfo.processInfo.systemUptime > deadline
        }

        private func record(
            _ result: NSTextCheckingResult?, flags: NSRegularExpression.MatchingFlags,
            stop: UnsafeMutablePointer<ObjCBool>
        ) {
            if flags.contains(.internalError) || expired {
                problem = .invalid
            } else if let result {
                if result.range.length == 0 { problem = .emptyMatch }
                matches.append(result)
            }
            if problem != nil { stop.pointee = true }
        }
    }

    func moving(from index: Int, by step: Int) -> Int {
        let count = ranges.count
        return count == 0 ? 0 : (index + step + count) % count
    }

    func matchesDocument(_ text: String) -> Bool {
        projection.source.utf8.elementsEqual(text.utf8)
    }

    func replacement(in text: String, at index: Int?, value: String) -> MarkdownEdit? {
        guard matchesDocument(text), !ranges.isEmpty else { return nil }
        let replacement = Replacement(search: self, template: value)
        guard let index else { return replacement.all() }
        guard let edit = replacement.change(at: index) else { return nil }
        return projection.tables.checked(edit, in: text, changes: [edit])
    }

    private struct Replacement {
        let search: NoteTextSearch
        let template: String

        func all() -> MarkdownEdit? {
            let source = search.projection.source
            let updated = NSMutableString(string: source)
            var changes = [MarkdownEdit]()
            var remaining = search.matches[...]
            while !remaining.isEmpty {
                guard let edit = nextChange(in: &remaining) else { return nil }
                if !search.projection.tables.positions.isEmpty { changes.append(edit) }
                updated.replaceCharacters(in: edit.range, with: edit.replacement)
            }
            let edit = MarkdownEdit(NSRange(location: 0, length: source.utf16.count), updated as String)
            return search.projection.tables.checked(edit, in: source, changes: changes)
        }

        // Adjacent empty replacements may together erase an entire styled
        // run. Decide which markers to remove once, against the original text.
        private func nextChange(in remaining: inout ArraySlice<NSTextCheckingResult>) -> MarkdownEdit? {
            let last = remaining.removeLast()
            let index = remaining.endIndex
            guard !search.projection.unstyled, expandedTemplate(for: last).isEmpty else {
                return change(at: index)
            }
            var start = last.range.location
            while let prior = remaining.last, NSMaxRange(prior.range) == start, expandedTemplate(for: prior).isEmpty {
                start = remaining.removeLast().range.location
            }
            let ranges = search.ranges[remaining.endIndex...index]
            guard ranges.allSatisfy(search.projection.isComplete) else { return nil }
            let span = NSUnionRange(search.ranges[remaining.endIndex], search.ranges[index])
            return search.projection.replacing(span, with: "")
        }

        func change(at index: Int) -> MarkdownEdit? {
            guard search.ranges.indices.contains(index) else { return nil }
            let span = search.ranges[index]
            guard search.projection.isComplete(span) else { return nil }
            let match = search.matches[index]
            let inserted = search.projection.tables.encoded(expandedTemplate(for: match), at: span.location)
            if span.length == match.range.length, !inserted.isEmpty || search.projection.unstyled {
                return MarkdownEdit(span, inserted)
            }
            return search.projection.replacing(span, with: inserted)
        }

        private func expandedTemplate(for match: NSTextCheckingResult) -> String {
            search.expression?.replacementString(
                for: match, in: search.projection.text, offset: 0, template: template
            ) ?? template
        }
    }
}

/// Map rendered offsets through omitted punctuation, including link destinations.
/// Keep the underlying file intact even for a match spanning two styled runs.
private struct SearchProjection {
    let source: String
    let text: String
    private let rich: Bool
    let tables: TableSearchSurface
    private let wrappers: [MarkdownToken]
    private let gaps: [NSRange]
    private let starts: [Int]

    var unstyled: Bool { wrappers.isEmpty }

    init(_ source: String, rich: Bool) {
        self.source = source
        self.rich = rich
        let surface = TableSearchSurface(source, rich: rich)
        tables = surface
        let tokens = rich ? MarkdownSyntax.tokens(in: surface.text, inlineOnly: surface.positions) : []
        wrappers = tokens.filter(Self.wrapsContent)
        let hidden = surface.addingEscapes(to: Self.omitted(tokens, in: surface.text as NSString))
        gaps = hidden
        var omitted = 0
        starts = hidden.map { span in
            defer { omitted += span.length }
            return span.location - omitted
        }
        guard rich, !hidden.isEmpty || source.contains("![") || !surface.positions.isEmpty else {
            text = surface.text
            return
        }
        let visible = NSMutableString(string: surface.text)
        MarkdownPictures(in: surface.text, syntax: tokens).mask(in: visible)
        surface.maskBreaks(in: visible)
        for gap in hidden.reversed() { visible.deleteCharacters(in: gap) }
        text = visible as String
    }

    private static func wrapsContent(_ token: MarkdownToken) -> Bool {
        if case .task = token.kind { return false }
        return token.content != token.range && NSMaxRange(token.content) < NSMaxRange(token.range)
    }

    private static func omitted(_ tokens: [MarkdownToken], in source: NSString) -> [NSRange] {
        tokens.flatMap { token -> [NSRange] in
            if let prefix = token.paragraphPrefix(in: source) { return [prefix] }
            guard token.content != token.range else { return [] }
            let start = token.range.location
            let end = NSMaxRange(token.content)
            let left = NSRange(location: start, length: token.content.location - start)
            let right = NSRange(location: end, length: NSMaxRange(token.range) - end)
            return [left, right].filter { $0.length > 0 }
        }.sorted { $0.location < $1.location }
    }

    func visitRegions(_ visit: (NSRange) -> Bool) {
        let file = text as NSString
        let full = NSRange(location: 0, length: file.length)
        guard rich else {
            _ = visit(full)
            return
        }
        var offset = 0
        while offset < file.length {
            var end = 0
            let start = offset
            file.getLineStart(nil, end: &offset, contentsEnd: &end, for: NSRange(location: start, length: 0))
            if end > start, !visit(NSRange(location: start, length: end - start)) { return }
        }
    }

    func sourceRange(_ visible: NSRange) -> NSRange {
        let start = tables.start(includingEscapeAt: offset(visible.location))
        let end = offset(NSMaxRange(visible) - 1) + 1
        return NSRange(location: start, length: end - start)
    }

    private func offset(_ location: Int) -> Int {
        var lower = 0
        var upper = starts.count
        while lower < upper {
            let middle = (lower + upper) / 2
            if starts[middle] <= location { lower = middle + 1 } else { upper = middle }
        }
        guard lower > 0 else { return location }
        return location + NSMaxRange(gaps[lower - 1]) - starts[lower - 1]
    }

    func isComplete(_ span: NSRange) -> Bool {
        guard Range(span, in: source) != nil else { return false }
        return (source as NSString).rangeOfComposedCharacterSequences(for: span) == span
    }

    func replacing(_ span: NSRange, with inserted: String) -> MarkdownEdit? {
        // Keep the first run's style. Remove both delimiters of any subsequent
        // run whose entire visible content disappears into this replacement.
        let consumed = wrappers.filter { token in
            let inside = NSIntersectionRange(token.content, span) == token.content
            return inside && (token.range.location >= span.location || inserted.isEmpty)
        }
        let bounds = consumed.reduce(span) { NSUnionRange($0, $1.range) }
        guard isComplete(bounds) else { return nil }
        let file = source as NSString
        let retained = gaps.filter { gap in
            !tables.isEscape(gap) && NSIntersectionRange(gap, span).length > 0 &&
                !consumed.contains { NSIntersectionRange($0.range, gap).length > 0 }
        }
        let remainder = retained.map { file.substring(with: $0) }.joined()
        return MarkdownEdit(bounds, inserted + remainder)
    }
}
